#!/usr/bin/env tsx

/**
 * Scrape Canadian college programs using plain HTTP + cheerio (no API credits needed).
 *
 * Usage:
 *   npx tsx scripts/scrape-college-programs.ts                    # dry-run all
 *   npx tsx scripts/scrape-college-programs.ts --apply             # write to Supabase
 *   npx tsx scripts/scrape-college-programs.ts --province BC       # only BC colleges
 *   npx tsx scripts/scrape-college-programs.ts --college "SAIT"    # single college
 *   npx tsx scripts/scrape-college-programs.ts --max 100           # max programs per college
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'
import * as cheerio from 'cheerio'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const args = process.argv.slice(2)
function getArg(flag: string): string | undefined {
  const idx = args.indexOf(flag)
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : undefined
}

const applyMode = args.includes('--apply')
const provinceFilter = getArg('--province')?.split(',')
const collegeFilter = getArg('--college')
const maxPrograms = parseInt(getArg('--max') || '150', 10)

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// College configs with multiple URL strategies
// ---------------------------------------------------------------------------

interface CollegeConfig {
  name: string
  province: string
  /** Primary programs URL (alphabetical list preferred) */
  urls: string[]
  /** Link pattern to match program pages (regex on href) */
  linkPattern?: RegExp
}

const COLLEGES: CollegeConfig[] = [
  // ── British Columbia ──────────────────────────────────────────────────────
  { name: 'British Columbia Institute of Technology', province: 'BC',
    urls: ['https://www.bcit.ca/study/applied-natural-sciences/programs/', 'https://www.bcit.ca/study/business-media/programs/', 'https://www.bcit.ca/study/computing-it/programs/', 'https://www.bcit.ca/study/engineering/programs/', 'https://www.bcit.ca/study/health-sciences/programs/', 'https://www.bcit.ca/study/trades-apprenticeships/programs/'] },
  { name: 'Camosun College', province: 'BC', urls: ['https://camosun.ca/programs-courses'] },
  { name: 'Douglas College', province: 'BC', urls: ['https://www.douglascollege.ca/programs-courses/explore-programs'] },
  { name: 'Langara College', province: 'BC', urls: ['https://langara.ca/programs-and-courses/programs/index.html'] },
  { name: 'Okanagan College', province: 'BC', urls: ['https://www.okanagan.bc.ca/programs'] },
  { name: 'College of New Caledonia', province: 'BC', urls: ['https://cnc.bc.ca/programs'] },
  { name: 'Selkirk College', province: 'BC', urls: ['https://selkirk.ca/programs'] },
  { name: 'North Island College', province: 'BC', urls: ['https://www.nic.bc.ca/programs/'] },
  { name: 'Columbia College', province: 'BC', urls: ['https://www.columbiacollege.ca/programs/'] },
  { name: 'College of the Rockies', province: 'BC', urls: ['https://cotr.bc.ca/programs/'] },
  { name: 'Coast Mountain College', province: 'BC', urls: ['https://coastmountaincollege.ca/programs'] },
  { name: 'Vancouver Community College', province: 'BC', urls: ['https://www.vcc.ca/programs/'] },
  { name: 'Justice Institute of British Columbia', province: 'BC', urls: ['https://www.jibc.ca/programs'] },

  // ── Alberta ───────────────────────────────────────────────────────────────
  { name: 'SAIT', province: 'AB', urls: ['https://www.sait.ca/programs-and-courses'] },
  { name: 'NAIT', province: 'AB', urls: ['https://www.nait.ca/programs'] },
  { name: 'Bow Valley College', province: 'AB', urls: ['https://bowvalleycollege.ca/programs'] },
  { name: 'NorQuest College', province: 'AB', urls: ['https://www.norquest.ca/programs.aspx'] },
  { name: 'Lethbridge College', province: 'AB', urls: ['https://lethbridgecollege.ca/programs'] },
  { name: 'Medicine Hat College', province: 'AB', urls: ['https://www.mhc.ab.ca/ProgramsandCourses'] },
  { name: 'Olds College of Agriculture & Technology', province: 'AB', urls: ['https://www.oldscollege.ca/programs/index.html'] },
  { name: 'Lakeland College', province: 'AB', urls: ['https://www.lakelandcollege.ca/programs/'] },
  { name: 'Northwestern Polytechnic', province: 'AB', urls: ['https://www.nwpolytech.ca/programs/'] },
  { name: 'Red Deer Polytechnic', province: 'AB', urls: ['https://rdpolytech.ca/programs'] },
  { name: 'Keyano College', province: 'AB', urls: ['https://www.keyano.ca/en/programs-and-courses/programs-and-courses.aspx'] },

  // ── Saskatchewan ──────────────────────────────────────────────────────────
  { name: 'Saskatchewan Polytechnic', province: 'SK', urls: ['https://saskpolytech.ca/programs-and-courses/'] },
  { name: 'Carlton Trail College', province: 'SK', urls: ['https://www.carltontrailcollege.com/programs/'] },
  { name: 'Great Plains College', province: 'SK', urls: ['https://www.greatplainscollege.ca/programs'] },
  { name: 'Parkland College', province: 'SK', urls: ['https://www.parklandcollege.sk.ca/programs'] },

  // ── Manitoba ──────────────────────────────────────────────────────────────
  { name: 'Red River College Polytechnic', province: 'MB', urls: ['https://www.rrc.ca/explore/programs/'] },
  { name: 'Assiniboine Community College', province: 'MB', urls: ['https://assiniboine.net/programs'] },
  { name: 'University College of the North', province: 'MB', urls: ['https://www.ucn.ca/academics/programs/'] },

  // ── Ontario ───────────────────────────────────────────────────────────────
  { name: 'Seneca Polytechnic', province: 'ON',
    urls: ['https://www.senecapolytechnic.ca/programs/alphabetical.html'],
    linkPattern: /\/programs\/fulltime\/[A-Z]+\.html/ },
  { name: 'Humber Polytechnic', province: 'ON', urls: ['https://humber.ca/programs.html'] },
  { name: 'George Brown College', province: 'ON', urls: ['https://www.georgebrown.ca/programs'] },
  { name: 'Sheridan College', province: 'ON', urls: ['https://www.sheridancollege.ca/programs'] },
  { name: 'Centennial College', province: 'ON', urls: ['https://www.centennialcollege.ca/programs-courses'] },
  { name: 'Conestoga College', province: 'ON', urls: ['https://www.conestogac.on.ca/programs'] },
  { name: 'Algonquin College', province: 'ON', urls: ['https://www.algonquincollege.com/programs/'] },
  { name: 'Fanshawe College', province: 'ON', urls: ['https://www.fanshawec.ca/programs-and-courses/programs'] },
  { name: 'Mohawk College', province: 'ON', urls: ['https://www.mohawkcollege.ca/programs'] },
  { name: 'Durham College', province: 'ON', urls: ['https://durhamcollege.ca/programs'] },
  { name: 'Niagara College', province: 'ON', urls: ['https://www.niagaracollege.ca/programs/'] },
  { name: 'Georgian College', province: 'ON', urls: ['https://www.georgiancollege.ca/programs/'] },
  { name: 'St. Lawrence College', province: 'ON', urls: ['https://www.stlawrencecollege.ca/programs/'] },
  { name: 'Fleming College', province: 'ON', urls: ['https://flemingcollege.ca/programs'] },
  { name: 'Lambton College', province: 'ON', urls: ['https://www.lambtoncollege.ca/programs/'] },
  { name: 'Loyalist College', province: 'ON', urls: ['https://www.loyalistcollege.com/programs/'] },
  { name: 'Cambrian College', province: 'ON', urls: ['https://cambriancollege.ca/programs/'] },
  { name: 'Confederation College', province: 'ON', urls: ['https://www.confederationcollege.ca/programs'] },
  { name: 'La Cité', province: 'ON', urls: ['https://www.collegelacite.ca/programmes'] },
  { name: 'Collège Boréal', province: 'ON', urls: ['https://www.collegeboreal.ca/programmes'] },
  { name: 'Canadore College', province: 'ON', urls: ['https://www.canadorecollege.ca/programs'] },
  { name: 'Sault College', province: 'ON', urls: ['https://www.saultcollege.ca/programs'] },
  { name: 'Northern College', province: 'ON', urls: ['https://www.northerncollege.ca/programs/'] },
  { name: 'St. Clair College', province: 'ON', urls: ['https://www.stclaircollege.ca/programs'] },

  // ── Quebec ────────────────────────────────────────────────────────────────
  { name: 'Dawson College', province: 'QC', urls: ['https://www.dawsoncollege.qc.ca/programs/'] },
  { name: 'Vanier College', province: 'QC', urls: ['https://www.vaniercollege.qc.ca/programs/'] },
  { name: 'John Abbott College', province: 'QC', urls: ['https://www.johnabbott.qc.ca/academics/programs/'] },
  { name: 'Champlain College', province: 'QC', urls: ['https://www.champlaincollege.qc.ca/programs/'] },
  { name: 'Heritage College', province: 'QC', urls: ['https://www.cegep-heritage.qc.ca/programs/'] },
  { name: 'Cégep du Vieux Montréal', province: 'QC', urls: ['https://www.cvm.qc.ca/programmes/'] },
  { name: 'Cégep de Sherbrooke', province: 'QC', urls: ['https://www.cegepsherbrooke.qc.ca/fr/programmes-etudes'] },
  { name: 'Cégep Limoilou', province: 'QC', urls: ['https://www.cegeplimoilou.ca/futurs-etudiants/programmes/'] },

  // ── Atlantic ──────────────────────────────────────────────────────────────
  { name: 'Nova Scotia Community College', province: 'NS', urls: ['https://www.nscc.ca/programs-and-courses/programs/index.asp'] },
  { name: 'New Brunswick Community College', province: 'NB', urls: ['https://nbcc.ca/programs-courses'] },
  { name: 'Collège communautaire du Nouveau-Brunswick', province: 'NB', urls: ['https://ccnb.ca/programmes-et-cours/'] },
  { name: 'Holland College', province: 'PE', urls: ['https://www.hollandcollege.com/programs/index.html'] },
  { name: 'College of the North Atlantic', province: 'NL', urls: ['https://www.cna.nl.ca/programs-courses/'] },
  { name: 'Marine Institute', province: 'NL', urls: ['https://www.mi.mun.ca/programsandcourses/'] },

  // ── Territories ───────────────────────────────────────────────────────────
  { name: 'Aurora College', province: 'NT', urls: ['https://www.auroracollege.nt.ca/programs/'] },
  { name: 'Yukon University', province: 'YT', urls: ['https://www.yukonu.ca/programs'] },
  { name: 'Nunavut Arctic College', province: 'NU', urls: ['https://www.arcticcollege.ca/programs'] },
]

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
  if (upper.includes('MASTER') || upper.includes('MBA')) return 'Master'
  if (upper.includes('BACHELOR') || /\bB\.?SC\b/.test(upper) || /\bB\.?A\.?\b/.test(upper) || upper.includes('DEGREE')) return 'Bachelor'
  if (upper.includes('POST-GRADUATE') || upper.includes('POSTGRADUATE') || upper.includes('POST-GRAD') || upper.includes('GRAD CERT')) return 'Postgraduate Certificate'
  if (upper.includes('GRADUATE CERTIFICATE')) return 'Graduate Certificate'
  if (upper.includes('GRADUATE DIPLOMA')) return 'Graduate Diploma'
  if (upper.includes('ADVANCED DIPLOMA')) return 'Advanced Diploma'
  if (upper.includes('APPRENTICE') || upper.includes('JOURNEYPERSON')) return 'Apprenticeship'
  if (upper.includes('DIPLOMA')) return 'Diploma'
  if (upper.includes('CERTIFICATE')) return 'Certificate'
  return 'Diploma'
}

function inferLevel(degreeType: string): 'undergraduate' | 'graduate' | 'professional' {
  const grad = ['Master', 'Graduate Certificate', 'Graduate Diploma', 'Postgraduate Certificate']
  if (grad.includes(degreeType)) return 'graduate'
  return 'undergraduate'
}

async function fetchPage(url: string): Promise<string | null> {
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 20000)
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-CA,en;q=0.9,fr;q=0.8',
      },
      signal: controller.signal,
      redirect: 'follow',
    })
    clearTimeout(timeout)
    if (!res.ok) return null
    return await res.text()
  } catch {
    return null
  }
}

interface ExtractedProgram {
  name: string
  url: string
  degreeType: string
  level: 'undergraduate' | 'graduate' | 'professional'
}

// Noise words to skip
const SKIP_PATTERNS = /^(apply|admission|tuition|search|view all|explore|learn more|home|about|student|contact|login|menu|skip|back|international|compare|programs|programme|news|event|career|donate|give|campus|library|support|service|faq|help|alumni|employer|visit|copyright|privacy|terms|cancel|close|toggle|expand|collapse|cookie|accept|decline|submit|register|sign|log ?in|my ?account|bookmark|share|print|email|chat|call|phone|directions|map|parking|transit|bus|schedule|calendar|hours|holiday|closure)$/i

function isNoiseName(name: string): boolean {
  const trimmed = name.trim()
  if (trimmed.length < 4 || trimmed.length > 200) return true
  if (SKIP_PATTERNS.test(trimmed)) return true
  const lower = trimmed.toLowerCase()
  if (lower.includes('apply now') || lower.includes('learn more') || lower.includes('read more') ||
      lower.includes('view all') || lower.includes('see all') || lower.includes('explore our') ||
      lower.includes('back to') || lower.includes('skip to') || lower.includes('sign up') ||
      lower.includes('log in') || lower.includes('cookie') || lower.includes('privacy') ||
      lower.includes('terms of') || lower.includes('©') || lower.includes('copyright') ||
      lower.includes('contact us') || lower.includes('request info') || lower === 'programs' ||
      lower === 'courses' || lower === 'home' || lower === 'about') return true
  // Skip items that are mostly numbers or special chars
  if (/^\d+$/.test(trimmed)) return true
  return false
}

function extractPrograms(html: string, college: CollegeConfig, pageUrl: string): ExtractedProgram[] {
  const $ = cheerio.load(html)
  const programs: ExtractedProgram[] = []
  const seen = new Set<string>()
  const baseUrl = new URL(pageUrl).origin

  // Remove nav, header, footer to reduce noise
  $('nav, header, footer, .nav, .header, .footer, .breadcrumb, .sidebar, #sidebar, .menu, #menu').remove()

  // Collect all links
  $('a').each((_, el) => {
    const $el = $(el)
    let name = $el.text().trim().replace(/\s+/g, ' ')
    let href = $el.attr('href') || ''

    if (!name || isNoiseName(name)) return
    if (!href || href === '#' || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) return

    // Resolve relative URLs
    if (href.startsWith('/')) href = baseUrl + href
    if (!href.startsWith('http')) return

    // If college has a specific link pattern, use it
    if (college.linkPattern && !college.linkPattern.test(href)) return

    // Skip non-program links
    const hrefLower = href.toLowerCase()
    if (hrefLower.includes('/news') || hrefLower.includes('/events') || hrefLower.includes('/staff') ||
        hrefLower.includes('/contact') || hrefLower.includes('/about') || hrefLower.includes('/login') ||
        hrefLower.includes('/search') || hrefLower.includes('.pdf') || hrefLower.includes('/apply') ||
        hrefLower.includes('/admission') || hrefLower.includes('/tuition') || hrefLower.includes('/financial') ||
        hrefLower.includes('/career') || hrefLower.includes('/alumni') || hrefLower.includes('/library') ||
        hrefLower.includes('/bookstore') || hrefLower.includes('/campus') ||
        hrefLower.includes('facebook.com') || hrefLower.includes('twitter.com') || hrefLower.includes('instagram.com') ||
        hrefLower.includes('linkedin.com') || hrefLower.includes('youtube.com')) return

    // For pages without a linkPattern, require URL to look program-ish
    if (!college.linkPattern) {
      const looksLikeProgram = hrefLower.includes('/program') || hrefLower.includes('/course') ||
        hrefLower.includes('/diploma') || hrefLower.includes('/certificate') || hrefLower.includes('/degree') ||
        hrefLower.includes('/apprentice') || hrefLower.includes('/study/') || hrefLower.includes('/fulltime/') ||
        hrefLower.includes('/credential') || hrefLower.includes('/programme')
      if (!looksLikeProgram) return
    }

    // Deduplicate by URL
    const normalizedUrl = href.replace(/\/$/, '').replace(/#.*$/, '')
    if (seen.has(normalizedUrl)) return
    seen.add(normalizedUrl)

    // Skip category/index pages (they link to more programs, not a single program)
    if (normalizedUrl.endsWith('/programs') || normalizedUrl.endsWith('/programmes') ||
        normalizedUrl.endsWith('/courses') || normalizedUrl.endsWith('/index.html') ||
        normalizedUrl.endsWith('/index.asp') || normalizedUrl.endsWith('/index.php')) return

    const degreeType = extractDegreeType(name)
    programs.push({ name, url: href, degreeType, level: inferLevel(degreeType) })
  })

  return programs
}

// ---------------------------------------------------------------------------
// Supabase import
// ---------------------------------------------------------------------------

async function importPrograms(
  collegeName: string,
  programs: ExtractedProgram[],
): Promise<{ inserted: number; skipped: number }> {
  const { data: school } = await supabase
    .from('schools')
    .select('id')
    .eq('name', collegeName)
    .single()

  if (!school) {
    console.error(`  School "${collegeName}" not found in DB`)
    return { inserted: 0, skipped: 0 }
  }

  const { data: levels } = await supabase
    .from('program_levels')
    .select('id, name')

  const levelMap = new Map((levels || []).map(l => [l.name, l.id]))

  let inserted = 0
  let skipped = 0

  for (const prog of programs) {
    const slug = toSlug(prog.name)
    const levelId = levelMap.get(prog.level)
    if (!levelId) continue

    // Check if already exists
    const { data: existing } = await supabase
      .from('programs')
      .select('id')
      .eq('school_id', school.id)
      .eq('slug', slug)
      .single()

    if (existing) {
      skipped++
      continue
    }

    const { error } = await supabase
      .from('programs')
      .insert({
        school_id: school.id,
        level_id: levelId,
        name: prog.name,
        slug,
        degree_type: prog.degreeType,
        admissions_url: prog.url,
        data_source: 'scraped',
        is_published: true,
      })

    if (error) {
      if (error.message.includes('duplicate') || error.message.includes('unique')) {
        skipped++
      } else {
        console.error(`  Error inserting "${prog.name}": ${error.message}`)
      }
    } else {
      inserted++
    }
  }

  return { inserted, skipped }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('🏫 ScholarPath — College Program Scraper (cheerio)\n')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY RUN'}`)
  console.log('='.repeat(60))

  let colleges = COLLEGES
  if (provinceFilter) {
    colleges = colleges.filter(c => provinceFilter.includes(c.province))
  }
  if (collegeFilter) {
    const lower = collegeFilter.toLowerCase()
    colleges = colleges.filter(c => c.name.toLowerCase().includes(lower))
  }

  console.log(`\n🎯 Will scrape ${colleges.length} colleges\n`)

  let totalPrograms = 0
  let totalInserted = 0
  let totalSkipped = 0
  const successes: { name: string; count: number }[] = []
  const failures: string[] = []

  for (const college of colleges) {
    process.stdout.write(`📋 ${college.name} (${college.province})... `)

    let allPrograms: ExtractedProgram[] = []

    for (const url of college.urls) {
      const html = await fetchPage(url)
      if (!html) continue

      const programs = extractPrograms(html, college, url)
      allPrograms.push(...programs)
      await sleep(300)
    }

    // Deduplicate across multiple URLs
    const uniqueByUrl = new Map<string, ExtractedProgram>()
    for (const p of allPrograms) {
      const key = p.url.replace(/\/$/, '').replace(/#.*$/, '')
      if (!uniqueByUrl.has(key)) uniqueByUrl.set(key, p)
    }
    const programs = Array.from(uniqueByUrl.values()).slice(0, maxPrograms)
    totalPrograms += programs.length

    if (programs.length === 0) {
      console.log('0 programs found')
      failures.push(college.name)
    } else {
      if (applyMode) {
        const { inserted, skipped } = await importPrograms(college.name, programs)
        totalInserted += inserted
        totalSkipped += skipped
        console.log(`${programs.length} found → ${inserted} new, ${skipped} existing`)
        successes.push({ name: college.name, count: inserted })
      } else {
        console.log(`${programs.length} programs found`)
        programs.slice(0, 5).forEach(p => console.log(`    • ${p.name} (${p.degreeType})`))
        if (programs.length > 5) console.log(`    ... and ${programs.length - 5} more`)
        successes.push({ name: college.name, count: programs.length })
      }
    }

    await sleep(200)
  }

  // Summary
  console.log('\n' + '='.repeat(60))
  console.log('📊 Summary:')
  console.log(`  Colleges with programs: ${successes.length}/${colleges.length}`)
  console.log(`  Total programs found: ${totalPrograms}`)
  if (applyMode) {
    console.log(`  Inserted: ${totalInserted}`)
    console.log(`  Skipped (existing): ${totalSkipped}`)
  }
  if (successes.length > 0) {
    console.log(`\n  ✓ Top colleges by programs:`)
    successes
      .sort((a, b) => b.count - a.count)
      .slice(0, 15)
      .forEach(s => console.log(`    ${s.name}: ${s.count}`))
  }
  if (failures.length > 0) {
    console.log(`\n  ⚠️  No programs found (${failures.length}):`)
    failures.forEach(f => console.log(`    - ${f}`))
  }
  if (!applyMode) {
    console.log('\n💡 Run with --apply to insert programs into Supabase.')
  }
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
