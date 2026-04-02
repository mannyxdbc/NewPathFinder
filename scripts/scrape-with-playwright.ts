#!/usr/bin/env tsx

/**
 * Playwright-powered scraper for Canadian college & university programs.
 *
 * Handles JS-rendered SPAs that cheerio/fetch can't parse.
 * Scrapes program listings AND detail pages for requirements, tuition, descriptions.
 *
 * Usage:
 *   npx tsx scripts/scrape-with-playwright.ts                         # dry-run all colleges
 *   npx tsx scripts/scrape-with-playwright.ts --apply                  # write to Supabase
 *   npx tsx scripts/scrape-with-playwright.ts --province BC            # filter by province
 *   npx tsx scripts/scrape-with-playwright.ts --school "SAIT"          # single school
 *   npx tsx scripts/scrape-with-playwright.ts --max 50                 # max programs per school
 *   npx tsx scripts/scrape-with-playwright.ts --details-only           # only enrich existing programs
 *   npx tsx scripts/scrape-with-playwright.ts --colleges-only          # only colleges
 *   npx tsx scripts/scrape-with-playwright.ts --universities-only      # only universities
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { chromium, Browser, Page } from 'playwright'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const args = process.argv.slice(2)
function getArg(flag: string): string | undefined {
  const idx = args.indexOf(flag)
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : undefined
}

const applyMode = args.includes('--apply')
const detailsOnly = args.includes('--details-only')
const collegesOnly = args.includes('--colleges-only')
const universitiesOnly = args.includes('--universities-only')
const provinceFilter = getArg('--province')?.split(',')
const schoolFilter = getArg('--school')
const maxPrograms = parseInt(getArg('--max') || '100', 10)

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// School configs
// ---------------------------------------------------------------------------

interface SchoolConfig {
  name: string
  province: string
  programsUrl: string
  isCollege: boolean
}

const SCHOOLS: SchoolConfig[] = [
  // ── Colleges: BC ──────────────────────────────────────────────────────────
  { name: 'British Columbia Institute of Technology', province: 'BC', isCollege: true, programsUrl: 'https://www.bcit.ca/programs/' },
  { name: 'Camosun College', province: 'BC', isCollege: true, programsUrl: 'https://camosun.ca/programs-courses' },
  { name: 'Douglas College', province: 'BC', isCollege: true, programsUrl: 'https://www.douglascollege.ca/programs-courses/explore-programs' },
  { name: 'Langara College', province: 'BC', isCollege: true, programsUrl: 'https://langara.ca/programs-and-courses/programs/index.html' },
  { name: 'Okanagan College', province: 'BC', isCollege: true, programsUrl: 'https://www.okanagan.bc.ca/programs' },
  { name: 'College of New Caledonia', province: 'BC', isCollege: true, programsUrl: 'https://cnc.bc.ca/programs' },
  { name: 'Selkirk College', province: 'BC', isCollege: true, programsUrl: 'https://selkirk.ca/programs' },
  { name: 'North Island College', province: 'BC', isCollege: true, programsUrl: 'https://www.nic.bc.ca/programs/' },
  { name: 'Columbia College', province: 'BC', isCollege: true, programsUrl: 'https://www.columbiacollege.ca/programs/' },
  { name: 'College of the Rockies', province: 'BC', isCollege: true, programsUrl: 'https://cotr.bc.ca/programs/' },
  { name: 'Coast Mountain College', province: 'BC', isCollege: true, programsUrl: 'https://coastmountaincollege.ca/programs' },
  { name: 'Vancouver Community College', province: 'BC', isCollege: true, programsUrl: 'https://www.vcc.ca/programs/' },
  { name: 'Justice Institute of British Columbia', province: 'BC', isCollege: true, programsUrl: 'https://www.jibc.ca/programs' },

  // ── Colleges: Alberta ─────────────────────────────────────────────────────
  { name: 'SAIT', province: 'AB', isCollege: true, programsUrl: 'https://www.sait.ca/programs-and-courses' },
  { name: 'NAIT', province: 'AB', isCollege: true, programsUrl: 'https://www.nait.ca/programs' },
  { name: 'Bow Valley College', province: 'AB', isCollege: true, programsUrl: 'https://bowvalleycollege.ca/programs' },
  { name: 'NorQuest College', province: 'AB', isCollege: true, programsUrl: 'https://www.norquest.ca/programs.aspx' },
  { name: 'Lethbridge College', province: 'AB', isCollege: true, programsUrl: 'https://lethbridgecollege.ca/programs' },
  { name: 'Medicine Hat College', province: 'AB', isCollege: true, programsUrl: 'https://www.mhc.ab.ca/ProgramsandCourses' },
  { name: 'Olds College of Agriculture & Technology', province: 'AB', isCollege: true, programsUrl: 'https://www.oldscollege.ca/programs/index.html' },
  { name: 'Lakeland College', province: 'AB', isCollege: true, programsUrl: 'https://www.lakelandcollege.ca/programs/' },
  { name: 'Northwestern Polytechnic', province: 'AB', isCollege: true, programsUrl: 'https://www.nwpolytech.ca/programs/' },
  { name: 'Red Deer Polytechnic', province: 'AB', isCollege: true, programsUrl: 'https://rdpolytech.ca/programs' },
  { name: 'Keyano College', province: 'AB', isCollege: true, programsUrl: 'https://www.keyano.ca/en/programs-and-courses/programs-and-courses.aspx' },

  // ── Colleges: Saskatchewan ────────────────────────────────────────────────
  { name: 'Saskatchewan Polytechnic', province: 'SK', isCollege: true, programsUrl: 'https://saskpolytech.ca/programs-and-courses/' },
  { name: 'Carlton Trail College', province: 'SK', isCollege: true, programsUrl: 'https://www.carltontrailcollege.com/programs/' },
  { name: 'Great Plains College', province: 'SK', isCollege: true, programsUrl: 'https://www.greatplainscollege.ca/programs' },
  { name: 'Parkland College', province: 'SK', isCollege: true, programsUrl: 'https://www.parklandcollege.sk.ca/programs' },

  // ── Colleges: Manitoba ────────────────────────────────────────────────────
  { name: 'Red River College Polytechnic', province: 'MB', isCollege: true, programsUrl: 'https://www.rrc.ca/explore/programs/' },
  { name: 'Assiniboine Community College', province: 'MB', isCollege: true, programsUrl: 'https://assiniboine.net/programs' },
  { name: 'University College of the North', province: 'MB', isCollege: true, programsUrl: 'https://www.ucn.ca/academics/programs/' },

  // ── Colleges: Ontario ─────────────────────────────────────────────────────
  { name: 'Seneca Polytechnic', province: 'ON', isCollege: true, programsUrl: 'https://www.senecapolytechnic.ca/programs/alphabetical.html' },
  { name: 'Humber Polytechnic', province: 'ON', isCollege: true, programsUrl: 'https://humber.ca/programs.html' },
  { name: 'George Brown College', province: 'ON', isCollege: true, programsUrl: 'https://www.georgebrown.ca/programs' },
  { name: 'Sheridan College', province: 'ON', isCollege: true, programsUrl: 'https://www.sheridancollege.ca/programs' },
  { name: 'Centennial College', province: 'ON', isCollege: true, programsUrl: 'https://www.centennialcollege.ca/programs-courses' },
  { name: 'Conestoga College', province: 'ON', isCollege: true, programsUrl: 'https://www.conestogac.on.ca/programs' },
  { name: 'Algonquin College', province: 'ON', isCollege: true, programsUrl: 'https://www.algonquincollege.com/programs/' },
  { name: 'Fanshawe College', province: 'ON', isCollege: true, programsUrl: 'https://www.fanshawec.ca/programs-and-courses/programs' },
  { name: 'Mohawk College', province: 'ON', isCollege: true, programsUrl: 'https://www.mohawkcollege.ca/programs' },
  { name: 'Durham College', province: 'ON', isCollege: true, programsUrl: 'https://durhamcollege.ca/programs' },
  { name: 'Niagara College', province: 'ON', isCollege: true, programsUrl: 'https://www.niagaracollege.ca/programs/' },
  { name: 'Georgian College', province: 'ON', isCollege: true, programsUrl: 'https://www.georgiancollege.ca/programs/' },
  { name: 'St. Lawrence College', province: 'ON', isCollege: true, programsUrl: 'https://www.stlawrencecollege.ca/programs/' },
  { name: 'Fleming College', province: 'ON', isCollege: true, programsUrl: 'https://flemingcollege.ca/programs' },
  { name: 'Lambton College', province: 'ON', isCollege: true, programsUrl: 'https://www.lambtoncollege.ca/programs/' },
  { name: 'Loyalist College', province: 'ON', isCollege: true, programsUrl: 'https://www.loyalistcollege.com/programs/' },
  { name: 'Cambrian College', province: 'ON', isCollege: true, programsUrl: 'https://cambriancollege.ca/programs/' },
  { name: 'Confederation College', province: 'ON', isCollege: true, programsUrl: 'https://www.confederationcollege.ca/programs' },
  { name: 'La Cité', province: 'ON', isCollege: true, programsUrl: 'https://www.collegelacite.ca/programmes' },
  { name: 'Collège Boréal', province: 'ON', isCollege: true, programsUrl: 'https://www.collegeboreal.ca/programmes' },
  { name: 'Canadore College', province: 'ON', isCollege: true, programsUrl: 'https://www.canadorecollege.ca/programs' },
  { name: 'Sault College', province: 'ON', isCollege: true, programsUrl: 'https://www.saultcollege.ca/programs' },
  { name: 'Northern College', province: 'ON', isCollege: true, programsUrl: 'https://www.northerncollege.ca/programs/' },
  { name: 'St. Clair College', province: 'ON', isCollege: true, programsUrl: 'https://www.stclaircollege.ca/programs' },

  // ── Colleges: Quebec ──────────────────────────────────────────────────────
  { name: 'Dawson College', province: 'QC', isCollege: true, programsUrl: 'https://www.dawsoncollege.qc.ca/programs/' },
  { name: 'Vanier College', province: 'QC', isCollege: true, programsUrl: 'https://www.vaniercollege.qc.ca/programs/' },
  { name: 'John Abbott College', province: 'QC', isCollege: true, programsUrl: 'https://www.johnabbott.qc.ca/academics/programs/' },
  { name: 'Champlain College', province: 'QC', isCollege: true, programsUrl: 'https://www.champlaincollege.qc.ca/programs/' },
  { name: 'Heritage College', province: 'QC', isCollege: true, programsUrl: 'https://www.cegep-heritage.qc.ca/programs/' },
  { name: 'Cégep du Vieux Montréal', province: 'QC', isCollege: true, programsUrl: 'https://www.cvm.qc.ca/programmes/' },
  { name: 'Cégep de Sherbrooke', province: 'QC', isCollege: true, programsUrl: 'https://www.cegepsherbrooke.qc.ca/fr/programmes-etudes' },
  { name: 'Cégep Limoilou', province: 'QC', isCollege: true, programsUrl: 'https://www.cegeplimoilou.ca/futurs-etudiants/programmes/' },

  // ── Colleges: Atlantic ────────────────────────────────────────────────────
  { name: 'Nova Scotia Community College', province: 'NS', isCollege: true, programsUrl: 'https://www.nscc.ca/programs-and-courses/programs/index.asp' },
  { name: 'New Brunswick Community College', province: 'NB', isCollege: true, programsUrl: 'https://nbcc.ca/programs-courses' },
  { name: 'Collège communautaire du Nouveau-Brunswick', province: 'NB', isCollege: true, programsUrl: 'https://ccnb.ca/programmes-et-cours/' },
  { name: 'Holland College', province: 'PE', isCollege: true, programsUrl: 'https://www.hollandcollege.com/programs/index.html' },
  { name: 'College of the North Atlantic', province: 'NL', isCollege: true, programsUrl: 'https://www.cna.nl.ca/programs-courses/' },
  { name: 'Marine Institute', province: 'NL', isCollege: true, programsUrl: 'https://www.mi.mun.ca/programsandcourses/' },

  // ── Colleges: Territories ─────────────────────────────────────────────────
  { name: 'Aurora College', province: 'NT', isCollege: true, programsUrl: 'https://www.auroracollege.nt.ca/programs/' },
  { name: 'Yukon University', province: 'YT', isCollege: true, programsUrl: 'https://www.yukonu.ca/programs' },
  { name: 'Nunavut Arctic College', province: 'NU', isCollege: true, programsUrl: 'https://www.arcticcollege.ca/programs' },
]

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ScrapedProgram {
  name: string
  url: string
  degreeType: string
  level: 'undergraduate' | 'graduate' | 'professional'
  description?: string
  duration?: string
  tuitionDomestic?: number
  tuitionInternational?: number
  gpaMinimum?: string
  englishTest?: string
  toeflMin?: number
  ieltsMin?: number
  lorCount?: number
  sopRequired?: boolean
  otherRequirements?: string[]
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function extractDegreeType(text: string): string {
  const upper = text.toUpperCase()
  if (upper.includes('PHD') || upper.includes('DOCTORAL')) return 'PhD'
  if (upper.includes('MASTER OF BUSINESS') || upper.includes('MBA')) return 'MBA'
  if (upper.includes('MASTER OF SCIENCE') || upper.includes('MSC')) return 'MSc'
  if (upper.includes('MASTER OF ARTS') || /\bMA\b/.test(upper)) return 'MA'
  if (upper.includes('MASTER OF ENGINEERING') || upper.includes('MENG')) return 'MEng'
  if (upper.includes('MASTER OF EDUCATION') || upper.includes('MED')) return 'MEd'
  if (upper.includes('MASTER OF')) return 'Master'
  if (upper.includes('BACHELOR') || /\bB\.?SC\b/.test(upper) || /\bB\.?A\.?\b/.test(upper) || upper.includes('DEGREE')) return 'Bachelor'
  if (upper.includes('POST-GRADUATE') || upper.includes('POSTGRADUATE') || upper.includes('GRAD CERT')) return 'Postgraduate Certificate'
  if (upper.includes('GRADUATE CERTIFICATE')) return 'Graduate Certificate'
  if (upper.includes('GRADUATE DIPLOMA')) return 'Graduate Diploma'
  if (upper.includes('ADVANCED DIPLOMA')) return 'Advanced Diploma'
  if (upper.includes('APPRENTICE') || upper.includes('JOURNEYPERSON')) return 'Apprenticeship'
  if (upper.includes('DIPLOMA')) return 'Diploma'
  if (upper.includes('CERTIFICATE')) return 'Certificate'
  return 'Diploma'
}

function inferLevel(degreeType: string): 'undergraduate' | 'graduate' | 'professional' {
  const grad = ['PhD', 'MBA', 'MSc', 'MA', 'MEng', 'MEd', 'Master', 'Graduate Certificate', 'Graduate Diploma', 'Postgraduate Certificate']
  if (grad.includes(degreeType)) return 'graduate'
  return 'undergraduate'
}

function parseGpa(value: string): number | null {
  const num = parseFloat(value)
  if (!isNaN(num) && num <= 4.0 && num > 0) return num
  const letterMap: Record<string, number> = {
    'A+': 4.0, 'A': 4.0, 'A-': 3.7, 'B+': 3.3, 'B': 3.0, 'B-': 2.7, 'C+': 2.3, 'C': 2.0,
  }
  return letterMap[value.trim().toUpperCase()] ?? null
}

const NOISE_PATTERNS = /^(apply|admission|tuition|search|view all|explore|learn more|home|about|student|contact|login|menu|skip|back|programs|programme|news|event|career|donate|campus|library|support|faq|alumni|visit|copyright|privacy|terms|submit|register|sign|close|cookie|accept|share|print)$/i

function isNoise(name: string): boolean {
  const t = name.trim()
  if (t.length < 4 || t.length > 200) return true
  if (NOISE_PATTERNS.test(t)) return true
  const l = t.toLowerCase()
  return l.includes('apply now') || l.includes('learn more') || l.includes('read more') ||
    l.includes('view all') || l.includes('skip to') || l.includes('back to') ||
    l.includes('cookie') || l.includes('privacy') || l.includes('©') ||
    l.includes('contact us') || l === 'programs' || l === 'courses' || l === 'home'
}

// ---------------------------------------------------------------------------
// Playwright scraping
// ---------------------------------------------------------------------------

async function scrapeListingPage(page: Page, school: SchoolConfig): Promise<ScrapedProgram[]> {
  try {
    await page.goto(school.programsUrl, { waitUntil: 'networkidle', timeout: 30000 })
  } catch {
    // Fallback to domcontentloaded if networkidle times out
    try {
      await page.goto(school.programsUrl, { waitUntil: 'domcontentloaded', timeout: 15000 })
      await sleep(3000) // Give JS time to render
    } catch {
      return []
    }
  }

  // Wait a moment for any JS rendering
  await sleep(2000)

  // Extract all links from the page
  const links = await page.evaluate(() => {
    // Remove nav, header, footer
    document.querySelectorAll('nav, header, footer, .nav, .header, .footer, .breadcrumb, .sidebar').forEach(el => el.remove())

    const anchors = document.querySelectorAll('a[href]')
    const results: { name: string; href: string }[] = []

    anchors.forEach(a => {
      const name = (a.textContent || '').trim().replace(/\s+/g, ' ')
      const href = a.getAttribute('href') || ''
      if (name && href) results.push({ name, href })
    })

    return results
  })

  const baseUrl = new URL(school.programsUrl).origin
  const programs: ScrapedProgram[] = []
  const seen = new Set<string>()

  for (const { name, href } of links) {
    if (isNoise(name)) continue

    let url = href
    if (url.startsWith('/')) url = baseUrl + url
    if (!url.startsWith('http')) continue
    if (url.includes('#') && !url.includes('#/')) url = url.split('#')[0]

    // Skip non-program URLs
    const lower = url.toLowerCase()
    if (lower.includes('/news') || lower.includes('/events') || lower.includes('/staff') ||
        lower.includes('/contact') || lower.includes('/about/') || lower.includes('/login') ||
        lower.includes('/search') || lower.includes('.pdf') || lower.includes('/apply') ||
        lower.includes('/admission') || lower.includes('/tuition') || lower.includes('/financial') ||
        lower.includes('/career') || lower.includes('/alumni') || lower.includes('/library') ||
        lower.includes('facebook.com') || lower.includes('twitter.com') || lower.includes('instagram.com') ||
        lower.includes('linkedin.com') || lower.includes('youtube.com')) continue

    // Require URL to look program-ish
    const looksLikeProgram = lower.includes('/program') || lower.includes('/course') ||
      lower.includes('/diploma') || lower.includes('/certificate') || lower.includes('/degree') ||
      lower.includes('/apprentice') || lower.includes('/study/') || lower.includes('/fulltime/') ||
      lower.includes('/credential') || lower.includes('/programme')
    if (!looksLikeProgram) continue

    // Skip category/index pages
    const normalized = url.replace(/\/$/, '').replace(/#.*$/, '')
    if (normalized.endsWith('/programs') || normalized.endsWith('/programmes') ||
        normalized.endsWith('/courses') || normalized.endsWith('/index.html') ||
        normalized.endsWith('/index.asp')) continue

    if (seen.has(normalized)) continue
    seen.add(normalized)

    const degreeType = extractDegreeType(name)
    programs.push({
      name,
      url,
      degreeType,
      level: inferLevel(degreeType),
    })
  }

  return programs
}

async function scrapeDetailPage(page: Page, program: ScrapedProgram): Promise<ScrapedProgram> {
  try {
    await page.goto(program.url, { waitUntil: 'networkidle', timeout: 20000 })
  } catch {
    try {
      await page.goto(program.url, { waitUntil: 'domcontentloaded', timeout: 10000 })
      await sleep(2000)
    } catch {
      return program
    }
  }

  const text = await page.evaluate(() => {
    // Remove navigation, headers, footers before extracting text
    document.querySelectorAll('nav, header, footer, .nav, .header, .footer, .breadcrumb, .sidebar, #sidebar, .menu, #menu, [role="navigation"], [role="banner"]').forEach(el => el.remove())
    return document.body?.innerText || ''
  })
  if (!text || text.length < 100) return program

  // Clean common noise from beginning of text
  const cleanText = text
    .replace(/^[\s\S]*?(?:Skip to (?:main )?content|Main Content)\s*/i, '')
    .replace(/^(?:Programs?|International Students?|Apply|Why \w+|My\w+)\s*/gim, '')
    .trim()

  // Extract description — look for named sections first
  const descMatch = cleanText.match(/(?:overview|about (?:this|the) program|description|program\s+description|what you.ll learn|program\s+summary)[:\s]*\n*([\s\S]{50,600}?)(?:\n\n|\n(?:admission|require|tuition|fee|duration|career|how to|contact|apply))/i)
  if (descMatch) {
    program.description = descMatch[1].trim().replace(/\s+/g, ' ').slice(0, 500)
  } else {
    // Try first substantial paragraph after cleaning
    const paragraphs = cleanText.split('\n\n')
      .map(p => p.trim().replace(/\s+/g, ' '))
      .filter(p => p.length > 80 &&
        !p.toLowerCase().includes('menu') &&
        !p.toLowerCase().includes('search') &&
        !p.toLowerCase().includes('skip to') &&
        !p.toLowerCase().includes('cookie') &&
        !p.toLowerCase().startsWith('apply') &&
        !p.toLowerCase().startsWith('programs'))
    if (paragraphs.length > 0) {
      program.description = paragraphs[0].slice(0, 500)
    }
  }

  // Duration
  const durMatch = cleanText.match(/(?:duration|length|program\s*length)[:\s]*(\d+)\s*(months?|years?|semesters?|terms?|weeks?)/i)
    || cleanText.match(/(\d+)\s*(year|month|semester|term|week)s?\s*(?:program|full[- ]time|part[- ]time)/i)
    || cleanText.match(/(\d+)[- ](year|month|semester)/i)
  if (durMatch) {
    program.duration = `${durMatch[1]} ${durMatch[2].toLowerCase()}${parseInt(durMatch[1]) > 1 ? 's' : ''}`
  }

  // Tuition — domestic
  const tuitionDomMatch = cleanText.match(/(?:domestic|canadian|in[- ]?province).*?(?:tuition|fees?).*?\$\s*([\d,]+(?:\.\d{2})?)/i)
    || cleanText.match(/(?:tuition|fees?).*?(?:domestic|canadian).*?\$\s*([\d,]+(?:\.\d{2})?)/i)
    || cleanText.match(/\$\s*([\d,]+(?:\.\d{2})?)\s*(?:per year|\/year|annually|total)/i)
  if (tuitionDomMatch) {
    const val = parseFloat(tuitionDomMatch[1].replace(/,/g, ''))
    if (val > 100 && val < 100000) program.tuitionDomestic = val
  }

  // Tuition — international
  const tuitionIntlMatch = cleanText.match(/(?:international).*?(?:tuition|fees?).*?\$\s*([\d,]+(?:\.\d{2})?)/i)
    || cleanText.match(/(?:tuition|fees?).*?(?:international).*?\$\s*([\d,]+(?:\.\d{2})?)/i)
  if (tuitionIntlMatch) {
    const val = parseFloat(tuitionIntlMatch[1].replace(/,/g, ''))
    if (val > 100 && val < 200000) program.tuitionInternational = val
  }

  // GPA
  const gpaMatch = cleanText.match(/(?:minimum|required).*?(?:GPA|grade\s*point\s*average).*?([\d.]+)/i)
    || cleanText.match(/(?:GPA|grade\s*point).*?(?:minimum|required|of).*?([\d.]+)/i)
    || cleanText.match(/minimum.*?overall.*?average.*?(B\+|A-|[\d.]+%?)/i)
  if (gpaMatch) program.gpaMinimum = gpaMatch[1].trim()

  // English tests
  const toeflMatch = cleanText.match(/TOEFL.*?(?:overall|total|minimum|score|iBT).*?(\d{2,3})/i)
  if (toeflMatch) program.toeflMin = parseInt(toeflMatch[1])

  const ieltsMatch = cleanText.match(/IELTS.*?(?:overall|total|minimum|score|band).*?([\d.]+)/i)
  if (ieltsMatch) program.ieltsMin = parseFloat(ieltsMatch[1])

  if (program.toeflMin || program.ieltsMin) program.englishTest = 'required'

  // Letters of reference
  const lorMatch = cleanText.match(/(\d)\s*(?:letters?\s*of\s*(?:reference|recommendation)|references?\s*(?:required|letters?))/i)
    || cleanText.match(/(?:submit|provide|require)\s*(\d)\s*(?:references?|letters?)/i)
  if (lorMatch) program.lorCount = parseInt(lorMatch[1])

  // Statement of purpose
  if (/(?:statement\s*of\s*(?:purpose|interest|intent)|personal\s*statement|cover\s*letter).*?(?:required|must|submit)/i.test(cleanText) ||
      /(?:required|must|submit).*?(?:statement\s*of\s*(?:purpose|interest)|personal\s*statement)/i.test(cleanText)) {
    program.sopRequired = true
  }

  // Other requirements
  const otherReqs: string[] = []
  if (/portfolio/i.test(cleanText) && !/no portfolio/i.test(cleanText)) otherReqs.push('Portfolio required')
  if (/interview/i.test(cleanText) && !/no interview/i.test(cleanText)) otherReqs.push('Interview may be required')
  if (/prerequisite/i.test(cleanText)) otherReqs.push('Prerequisites apply')
  if (/(?:clinical|practicum|placement|co-?op)\s*(?:experience|hours|component)/i.test(cleanText)) otherReqs.push('Includes practicum/placement')
  if (/(?:first aid|cpr|immunization|criminal.*check|vulnerable.*sector|police.*check)/i.test(cleanText)) otherReqs.push('Background/health checks required')
  if (otherReqs.length > 0) program.otherRequirements = otherReqs

  // Update degree type from detail page if we had Unknown
  if (program.degreeType === 'Diploma') {
    const betterType = extractDegreeType(cleanText.slice(0, 1000))
    if (betterType !== 'Diploma') {
      program.degreeType = betterType
      program.level = inferLevel(betterType)
    }
  }

  return program
}

// ---------------------------------------------------------------------------
// Supabase import
// ---------------------------------------------------------------------------

async function importToSupabase(
  schoolName: string,
  programs: ScrapedProgram[],
): Promise<{ created: number; updated: number; reqs: number; tuition: number }> {
  const stats = { created: 0, updated: 0, reqs: 0, tuition: 0 }

  const { data: school } = await supabase
    .from('schools')
    .select('id')
    .eq('name', schoolName)
    .single()

  if (!school) {
    console.error(`  School "${schoolName}" not found in DB`)
    return stats
  }

  const { data: levels } = await supabase.from('program_levels').select('id, name')
  const levelMap = new Map((levels || []).map(l => [l.name, l.id]))

  for (const prog of programs) {
    const slug = toSlug(prog.name)
    const levelId = levelMap.get(prog.level)
    if (!levelId) continue

    // Check existing
    const { data: existing } = await supabase
      .from('programs')
      .select('id')
      .eq('school_id', school.id)
      .eq('slug', slug)
      .single()

    let programId: string

    if (existing) {
      // Update with enriched data
      const updates: Record<string, any> = { last_verified_at: new Date().toISOString() }
      if (prog.description) updates.description = prog.description
      if (prog.url) updates.admissions_url = prog.url
      if (prog.duration) {
        const numMatch = prog.duration.match(/(\d+)/)
        if (numMatch) {
          const num = parseInt(numMatch[1])
          if (prog.duration.includes('year')) updates.duration_months = num * 12
          else if (prog.duration.includes('semester')) updates.duration_months = num * 4
          else if (prog.duration.includes('week')) updates.duration_months = Math.ceil(num / 4)
          else updates.duration_months = num
        }
      }

      await supabase.from('programs').update(updates).eq('id', existing.id)
      programId = existing.id
      stats.updated++
    } else {
      let durationMonths = 24
      if (prog.duration) {
        const numMatch = prog.duration.match(/(\d+)/)
        if (numMatch) {
          const num = parseInt(numMatch[1])
          if (prog.duration.includes('year')) durationMonths = num * 12
          else if (prog.duration.includes('semester')) durationMonths = num * 4
          else if (prog.duration.includes('week')) durationMonths = Math.ceil(num / 4)
          else durationMonths = num
        }
      }

      const { data: newProg, error } = await supabase
        .from('programs')
        .insert({
          school_id: school.id,
          level_id: levelId,
          name: prog.name,
          slug,
          description: prog.description || `${prog.name} at ${schoolName}.`,
          degree_type: prog.degreeType,
          format: 'full-time',
          duration_months: durationMonths,
          admissions_url: prog.url,
          data_source: 'scraped',
          is_published: true,
        })
        .select()
        .single()

      if (error) {
        if (!error.message.includes('duplicate') && !error.message.includes('unique'))
          console.error(`  Error: ${prog.name}: ${error.message}`)
        continue
      }
      programId = newProg.id
      stats.created++
    }

    // Upsert admission requirements
    if (prog.gpaMinimum || prog.toeflMin || prog.ieltsMin || prog.lorCount || prog.sopRequired || prog.otherRequirements) {
      const gpaNum = prog.gpaMinimum ? parseGpa(prog.gpaMinimum) : null
      const reqData: Record<string, any> = {
        program_id: programId,
        last_verified_at: new Date().toISOString(),
      }
      if (gpaNum) reqData.gpa_minimum = gpaNum
      if (prog.lorCount) reqData.lor_count = prog.lorCount
      if (prog.sopRequired) reqData.sop_required = true
      if (prog.englishTest) reqData.english_test_required = 'required'
      if (prog.toeflMin || prog.ieltsMin) {
        const types: string[] = []
        if (prog.toeflMin) types.push(`TOEFL ${prog.toeflMin}`)
        if (prog.ieltsMin) types.push(`IELTS ${prog.ieltsMin}`)
        reqData.english_test_types = types.join(', ')
        if (prog.toeflMin) reqData.english_min_score = prog.toeflMin
      }
      if (prog.otherRequirements) reqData.other_requirements = prog.otherRequirements.join('; ')

      const { error } = await supabase
        .from('admission_requirements')
        .upsert(reqData, { onConflict: 'program_id' })
      if (!error) stats.reqs++
    }

    // Upsert tuition
    if (prog.tuitionDomestic || prog.tuitionInternational) {
      const { error } = await supabase
        .from('tuition')
        .upsert({
          program_id: programId,
          total_tuition: prog.tuitionDomestic || prog.tuitionInternational || null,
          currency: 'CAD',
          academic_year: '2025-2026',
          source_url: prog.url,
          last_verified_at: new Date().toISOString(),
        }, { onConflict: 'program_id' })
      if (!error) stats.tuition++
    }
  }

  return stats
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('🎭 ScholarPath — Playwright Program Scraper\n')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY RUN'}`)
  if (detailsOnly) console.log('  Details-only: enriching existing programs')
  console.log(`  Max programs per school: ${maxPrograms}`)
  console.log('='.repeat(60))

  // Filter schools
  let schools = SCHOOLS
  if (collegesOnly) schools = schools.filter(s => s.isCollege)
  if (universitiesOnly) schools = schools.filter(s => !s.isCollege)
  if (provinceFilter) schools = schools.filter(s => provinceFilter.includes(s.province))
  if (schoolFilter) {
    const lower = schoolFilter.toLowerCase()
    schools = schools.filter(s => s.name.toLowerCase().includes(lower))
  }

  console.log(`\n🎯 Will scrape ${schools.length} schools\n`)

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    locale: 'en-CA',
  })
  const page = await context.newPage()

  let totalPrograms = 0
  let totalCreated = 0
  let totalUpdated = 0
  let totalReqs = 0
  let totalTuition = 0
  const successes: { name: string; found: number; details: number }[] = []
  const failures: string[] = []

  for (const school of schools) {
    process.stdout.write(`\n📋 ${school.name} (${school.province})... `)

    // Step 1: Scrape listing page
    let programs: ScrapedProgram[]

    if (detailsOnly) {
      // In details-only mode, load existing programs from DB
      const { data: dbSchool } = await supabase.from('schools').select('id').eq('name', school.name).single()
      if (!dbSchool) { console.log('not in DB'); failures.push(school.name); continue }

      const { data: dbPrograms } = await supabase
        .from('programs')
        .select('name, admissions_url, degree_type')
        .eq('school_id', dbSchool.id)
        .not('admissions_url', 'is', null)
        .limit(maxPrograms)

      programs = (dbPrograms || []).map(p => ({
        name: p.name,
        url: p.admissions_url!,
        degreeType: p.degree_type,
        level: inferLevel(p.degree_type),
      }))
      console.log(`${programs.length} existing programs to enrich`)
    } else {
      programs = await scrapeListingPage(page, school)
      programs = programs.slice(0, maxPrograms)
      console.log(`${programs.length} programs found`)
    }

    if (programs.length === 0) {
      failures.push(school.name)
      continue
    }

    totalPrograms += programs.length

    // Step 2: Scrape detail pages
    let detailsScraped = 0
    const maxDetails = Math.min(programs.length, 30) // Cap detail scraping per school
    console.log(`  Scraping details for up to ${maxDetails} programs...`)

    for (let i = 0; i < maxDetails; i++) {
      try {
        await scrapeDetailPage(page, programs[i])
        detailsScraped++
        process.stdout.write('.')
      } catch {
        process.stdout.write('x')
      }
      await sleep(500) // Polite delay
    }
    console.log(` ${detailsScraped} details scraped`)

    // Step 3: Import
    if (applyMode) {
      const stats = await importToSupabase(school.name, programs)
      totalCreated += stats.created
      totalUpdated += stats.updated
      totalReqs += stats.reqs
      totalTuition += stats.tuition
      console.log(`  → ${stats.created} new, ${stats.updated} updated, ${stats.reqs} reqs, ${stats.tuition} tuition`)
    } else {
      // Show sample
      const withDesc = programs.filter(p => p.description)
      const withTuition = programs.filter(p => p.tuitionDomestic)
      const withReqs = programs.filter(p => p.gpaMinimum || p.toeflMin || p.ieltsMin)
      console.log(`  Data: ${withDesc.length} descriptions, ${withTuition.length} tuition, ${withReqs.length} requirements`)
      programs.slice(0, 3).forEach(p => {
        console.log(`    • ${p.name} (${p.degreeType})`)
        if (p.description) console.log(`      ${p.description.slice(0, 100)}...`)
        if (p.tuitionDomestic) console.log(`      Tuition: $${p.tuitionDomestic.toLocaleString()} CAD`)
      })
    }

    successes.push({ name: school.name, found: programs.length, details: detailsScraped })
  }

  await browser.close()

  // Summary
  console.log('\n' + '='.repeat(60))
  console.log('📊 Summary:')
  console.log(`  Schools processed: ${successes.length}/${schools.length}`)
  console.log(`  Total programs: ${totalPrograms}`)
  if (applyMode) {
    console.log(`  Created: ${totalCreated}`)
    console.log(`  Updated: ${totalUpdated}`)
    console.log(`  Requirements: ${totalReqs}`)
    console.log(`  Tuition records: ${totalTuition}`)
  }
  if (successes.length > 0) {
    console.log(`\n  ✓ Top schools:`)
    successes.sort((a, b) => b.found - a.found).slice(0, 15)
      .forEach(s => console.log(`    ${s.name}: ${s.found} programs (${s.details} with details)`))
  }
  if (failures.length > 0) {
    console.log(`\n  ⚠️  No programs found (${failures.length}):`)
    failures.forEach(f => console.log(`    - ${f}`))
  }
  if (!applyMode) console.log('\n💡 Run with --apply to write to Supabase.')
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
