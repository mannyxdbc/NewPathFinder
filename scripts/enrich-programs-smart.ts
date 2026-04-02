#!/usr/bin/env tsx

/**
 * Smart program enrichment using Playwright + advanced parsing.
 *
 * Designed for Canadian college/university pages that don't follow standard
 * formats. Extracts admission requirements, tuition, descriptions, and duration
 * using context-aware parsing (not just simple regex).
 *
 * Usage:
 *   npx tsx scripts/enrich-programs-smart.ts                         # dry-run
 *   npx tsx scripts/enrich-programs-smart.ts --apply                  # write to Supabase
 *   npx tsx scripts/enrich-programs-smart.ts --school "Seneca"        # single school
 *   npx tsx scripts/enrich-programs-smart.ts --province ON            # by province
 *   npx tsx scripts/enrich-programs-smart.ts --max 30                 # max per school
 *   npx tsx scripts/enrich-programs-smart.ts --skip-has-data          # skip already enriched
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { chromium, Page } from 'playwright'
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
const skipHasData = args.includes('--skip-has-data')
const provinceFilter = getArg('--province')?.split(',')
const schoolFilter = getArg('--school')
const maxPerSchool = parseInt(getArg('--max') || '50', 10)

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// Smart text extraction from page
// ---------------------------------------------------------------------------

interface PageSections {
  full: string
  admission: string
  tuition: string
  overview: string
  duration: string
}

async function extractPageSections(page: Page, url: string): Promise<PageSections | null> {
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 25000 })
  } catch {
    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 12000 })
      await sleep(3000)
    } catch {
      return null
    }
  }

  // Extract sections using page.evaluate with inline logic to avoid TSX transform issues
  return await page.evaluate((sectionKeywords) => {
    // Remove noise elements
    const removeSelectors = 'nav, header, footer, .nav, .header, .footer, .breadcrumb, .sidebar, #sidebar, [role="navigation"], [role="banner"], .cookie-banner, #cookie-consent, .chat-widget'
    document.querySelectorAll(removeSelectors).forEach(el => el.remove())

    const fullText = document.body?.innerText || ''

    const sections: Record<string, string> = {}
    for (const [key, keywords] of Object.entries(sectionKeywords)) {
      let found = ''

      // Try to find by heading elements
      const headings = document.querySelectorAll('h1, h2, h3, h4, h5, h6')
      for (let hi = 0; hi < headings.length; hi++) {
        const h = headings[hi]
        const hText = (h.textContent || '').toLowerCase()
        if ((keywords as string[]).some(k => hText.includes(k))) {
          let content = ''
          let el = h.nextElementSibling
          while (el) {
            if (['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(el.tagName)) break
            content += (el.textContent || '') + '\n'
            el = el.nextElementSibling
          }
          if (content.trim().length > 20) { found = content.trim(); break }
        }
      }

      // Fallback: find by text patterns
      if (!found) {
        const lines = fullText.split('\n')
        for (let i = 0; i < lines.length; i++) {
          const lower = lines[i].toLowerCase().trim()
          if ((keywords as string[]).some(k => lower.includes(k)) && lower.length < 100) {
            found = lines.slice(i, i + 30).join('\n')
            break
          }
        }
      }

      sections[key] = found
    }

    return {
      full: fullText.slice(0, 8000),
      admission: sections.admission || '',
      tuition: sections.tuition || '',
      overview: sections.overview || '',
      duration: sections.duration || '',
    }
  }, {
    admission: ['admission', 'requirement', 'eligibility', 'entrance', 'apply', 'how to qualify', 'what you need', 'prerequisites'],
    tuition: ['tuition', 'fees', 'cost', 'financial', 'program cost', 'program fee'],
    overview: ['overview', 'about this', 'about the program', 'program description', "what you'll learn", 'program summary', 'description'],
    duration: ['duration', 'program length', 'program info', 'credential', 'at a glance', 'quick facts', 'program details'],
  })
}

// ---------------------------------------------------------------------------
// Smart parsers for college-style data
// ---------------------------------------------------------------------------

interface ParsedRequirements {
  gpaMinimum: number | null
  gpaNote: string | null
  englishTestRequired: boolean
  toeflMin: number | null
  ieltsMin: number | null
  englishTestTypes: string | null
  lorCount: number | null
  sopRequired: boolean
  workExpYears: number | null
  otherRequirements: string[]
}

function parseRequirements(sections: PageSections): ParsedRequirements {
  const result: ParsedRequirements = {
    gpaMinimum: null,
    gpaNote: null,
    englishTestRequired: false,
    toeflMin: null,
    ieltsMin: null,
    englishTestTypes: null,
    lorCount: null,
    sopRequired: false,
    workExpYears: null,
    otherRequirements: [],
  }

  // Combine admission section with full text for broader search
  const admText = sections.admission || ''
  const searchText = admText.length > 100 ? admText : sections.full.slice(0, 5000)

  // ── GPA / Grade average ──────────────────────────────────────────────────
  // College-style: "minimum average of 65%", "minimum 70%", "overall average of 3.0"
  // University-style: "minimum GPA of 3.0", "GPA: 3.3/4.0"

  // Percentage-based (Canadian colleges)
  const pctMatch = searchText.match(/(?:minimum|min\.?|required|overall|cumulative)[\s\w]*?(?:average|grade|mark|GPA)[\s\w]{0,20}?(\d{2,3})\s*%/i)
    || searchText.match(/(\d{2,3})\s*%\s*(?:average|overall|minimum|or higher|or above|cumulative)/i)
    || searchText.match(/(?:average|grade|mark)[\s\w]{0,15}?(?:of|at least|minimum)\s*(\d{2,3})\s*%/i)
  if (pctMatch) {
    const pct = parseInt(pctMatch[1])
    if (pct >= 50 && pct <= 100) {
      // Convert percentage to 4.0 scale (rough: 90+=4.0, 80-89=3.5, 70-79=3.0, 60-69=2.5)
      if (pct >= 90) result.gpaMinimum = 4.0
      else if (pct >= 85) result.gpaMinimum = 3.7
      else if (pct >= 80) result.gpaMinimum = 3.5
      else if (pct >= 75) result.gpaMinimum = 3.0
      else if (pct >= 70) result.gpaMinimum = 2.7
      else if (pct >= 65) result.gpaMinimum = 2.3
      else result.gpaMinimum = 2.0
      result.gpaNote = `${pct}% average`
    }
  }

  // 4.0-scale GPA
  if (!result.gpaMinimum) {
    const gpaMatch = searchText.match(/(?:minimum|min\.?|required|overall|cumulative)[\s\w]*?(?:GPA|grade\s*point)[\s:]*(\d\.\d{1,2})/i)
      || searchText.match(/(?:GPA|grade\s*point)[\s:]*(?:of\s*)?(\d\.\d{1,2})\s*(?:\/\s*4|on a 4|or higher|minimum|required)/i)
    if (gpaMatch) {
      const gpa = parseFloat(gpaMatch[1])
      if (gpa >= 1.0 && gpa <= 4.0) result.gpaMinimum = gpa
    }
  }

  // Letter grade: "B average", "B+ minimum"
  if (!result.gpaMinimum) {
    const letterMatch = searchText.match(/(?:minimum|required|overall)\s*(?:of\s*)?(?:a\s*)?([A-B][+-]?)\s*(?:average|standing|grade|or (?:higher|above|better))/i)
      || searchText.match(/([A-B][+-]?)\s*(?:average|standing)\s*(?:minimum|required|or (?:higher|above))/i)
    if (letterMatch) {
      const map: Record<string, number> = { 'A+': 4.0, 'A': 4.0, 'A-': 3.7, 'B+': 3.3, 'B': 3.0, 'B-': 2.7 }
      result.gpaMinimum = map[letterMatch[1].toUpperCase()] ?? null
      if (result.gpaMinimum) result.gpaNote = `${letterMatch[1]} average`
    }
  }

  // ── English proficiency ──────────────────────────────────────────────────
  const toeflMatch = searchText.match(/TOEFL[\s\w]*?(?:iBT|overall|total|minimum|score|:)[\s:]*(\d{2,3})/i)
    || searchText.match(/(\d{2,3})\s*(?:on the|on)\s*TOEFL/i)
  if (toeflMatch) {
    const score = parseInt(toeflMatch[1])
    if (score >= 40 && score <= 120) {
      result.toeflMin = score
      result.englishTestRequired = true
    }
  }

  const ieltsMatch = searchText.match(/IELTS[\s\w]*?(?:overall|total|minimum|score|band|:)[\s:]*(\d\.?\d?)/i)
    || searchText.match(/(\d\.?\d?)\s*(?:on the|on|overall)\s*IELTS/i)
  if (ieltsMatch) {
    const score = parseFloat(ieltsMatch[1])
    if (score >= 4.0 && score <= 9.0) {
      result.ieltsMin = score
      result.englishTestRequired = true
    }
  }

  // Other English tests
  const testTypes: string[] = []
  if (result.toeflMin) testTypes.push(`TOEFL iBT ${result.toeflMin}`)
  if (result.ieltsMin) testTypes.push(`IELTS ${result.ieltsMin}`)
  const duoMatch = searchText.match(/Duolingo[\s\w]*?(\d{2,3})/i)
  if (duoMatch) { testTypes.push(`Duolingo ${duoMatch[1]}`); result.englishTestRequired = true }
  const pteMatch = searchText.match(/PTE[\s\w]*?(?:Academic)?[\s\w]*?(\d{2,3})/i)
  if (pteMatch && parseInt(pteMatch[1]) >= 30) { testTypes.push(`PTE ${pteMatch[1]}`); result.englishTestRequired = true }
  const celpipMatch = searchText.match(/CELPIP[\s\w]*?(\d{1,2})/i)
  if (celpipMatch) { testTypes.push(`CELPIP ${celpipMatch[1]}`); result.englishTestRequired = true }

  // Generic English requirement mention
  if (!result.englishTestRequired && /(?:english\s*(?:language\s*)?(?:proficiency|requirement|test)|proof\s*of\s*english)/i.test(searchText)) {
    result.englishTestRequired = true
  }
  if (testTypes.length > 0) result.englishTestTypes = testTypes.join(', ')

  // ── Letters of reference ─────────────────────────────────────────────────
  const lorMatch = searchText.match(/(\d)\s*(?:letters?\s*of\s*(?:reference|recommendation)|references?\s*(?:required|letters?))/i)
    || searchText.match(/(?:submit|provide|require|include)\s*(\d)\s*(?:references?|letters?\s*of\s*(?:ref|rec))/i)
    || searchText.match(/(?:references?|letters?)\s*:\s*(\d)/i)
  if (lorMatch) result.lorCount = parseInt(lorMatch[1])

  // ── Statement of purpose ─────────────────────────────────────────────────
  if (/(?:statement\s*of\s*(?:purpose|interest|intent)|personal\s*statement|letter\s*of\s*intent|cover\s*letter|personal\s*essay|motivat(?:ion|ing)\s*letter)\s*(?:required|is required|must|submit)/i.test(searchText) ||
      /(?:required|must|submit|include|provide)[\s\S]{0,30}?(?:statement\s*of\s*(?:purpose|interest)|personal\s*statement|letter\s*of\s*intent)/i.test(searchText)) {
    result.sopRequired = true
  }

  // ── Work experience ──────────────────────────────────────────────────────
  const workMatch = searchText.match(/(\d+)\s*(?:years?|yrs?)\s*(?:of\s*)?(?:work|professional|industry|related|relevant)\s*experience/i)
    || searchText.match(/(?:work|professional|industry|related)\s*experience[\s\w]{0,15}?(\d+)\s*(?:years?|yrs?)/i)
  if (workMatch) result.workExpYears = parseInt(workMatch[1])

  // ── Other requirements (college-specific) ────────────────────────────────
  const other: string[] = []

  // High school requirements
  const hsMatch = searchText.match(/((?:Ontario|OSSD|BC|Alberta|Canadian|provincial)\s*(?:Secondary|High)\s*School\s*(?:Diploma|Graduate|Graduation)[\w\s,()]*?(?:\.|$))/im)
  if (hsMatch) other.push(hsMatch[1].trim().slice(0, 150))

  // Specific courses required
  const courseMatches = searchText.match(/(?:Grade\s*1[0-2]|Senior)\s*(?:English|Math|Science|Biology|Chemistry|Physics|Calculus)[\w\s()]*?(?:or equivalent|minimum|\d{2}%|$)/gi)
  if (courseMatches) {
    const courses = [...new Set(courseMatches.map(c => c.trim().slice(0, 100)))]
    if (courses.length > 0) other.push('Required courses: ' + courses.slice(0, 3).join('; '))
  }

  // Portfolio / audition
  if (/portfolio[\s\w]*?(?:required|submission|submit|must)/i.test(searchText) || /(?:required|submit|must)[\s\w]*?portfolio/i.test(searchText))
    other.push('Portfolio required')
  if (/audition[\s\w]*?(?:required|must|perform)/i.test(searchText))
    other.push('Audition required')

  // Interview
  if (/interview[\s\w]*?(?:required|may be|part of)/i.test(searchText) && !/no interview/i.test(searchText))
    other.push('Interview may be required')

  // Background checks
  if (/(?:criminal\s*(?:record|background)\s*check|vulnerable\s*sector|police\s*(?:check|clearance))/i.test(searchText))
    other.push('Criminal record check required')
  if (/(?:immunization|vaccination|health\s*(?:form|clearance|screening))/i.test(searchText))
    other.push('Health/immunization records required')
  if (/(?:first\s*aid|CPR|Standard\s*First\s*Aid)/i.test(searchText))
    other.push('First Aid/CPR certification required')

  // Fitness / physical
  if (/(?:fitness\s*test|physical\s*(?:fitness|assessment|test)|swim\s*test)/i.test(searchText))
    other.push('Physical fitness test required')

  // Practicum / co-op / placement
  if (/(?:mandatory|required)[\s\w]*?(?:co-?op|practicum|field\s*placement|clinical\s*placement|work\s*placement|internship)/i.test(searchText))
    other.push('Includes mandatory practicum/placement')

  // Certifications
  if (/(?:valid|current)[\s\w]*?(?:driver.?s?\s*licen[cs]e|class\s*\d)/i.test(searchText))
    other.push("Driver's license required")

  // Mature student option
  if (/mature\s*student/i.test(searchText))
    other.push('Mature student pathway available')

  if (other.length > 0) result.otherRequirements = other

  return result
}

interface ParsedTuition {
  domestic: number | null
  international: number | null
  perSemester: boolean
  note: string | null
}

function parseTuition(sections: PageSections): ParsedTuition {
  const result: ParsedTuition = { domestic: null, international: null, perSemester: false, note: null }

  const tuitionText = sections.tuition || sections.full.slice(0, 5000)

  // Parse dollar amounts near "domestic" / "canadian" keywords
  const domPatterns = [
    /(?:domestic|canadian|in[- ]?province|resident)[\s\S]{0,80}?\$\s*([\d,]+(?:\.\d{2})?)/i,
    /\$\s*([\d,]+(?:\.\d{2})?)[\s\S]{0,30}?(?:domestic|canadian|in[- ]?province)/i,
    /(?:tuition|program\s*(?:fee|cost))[\s:]*\$\s*([\d,]+(?:\.\d{2})?)/i,
    /(?:total|estimated)\s*(?:cost|tuition|fees?)[\s:]*\$\s*([\d,]+(?:\.\d{2})?)/i,
  ]
  for (const pat of domPatterns) {
    const m = tuitionText.match(pat)
    if (m) {
      const val = parseFloat(m[1].replace(/,/g, ''))
      if (val >= 500 && val < 100000) { result.domestic = val; break }
    }
  }

  // International
  const intlPatterns = [
    /(?:international|foreign|out[- ]?of[- ]?province)[\s\S]{0,80}?\$\s*([\d,]+(?:\.\d{2})?)/i,
    /\$\s*([\d,]+(?:\.\d{2})?)[\s\S]{0,30}?(?:international|foreign)/i,
  ]
  for (const pat of intlPatterns) {
    const m = tuitionText.match(pat)
    if (m) {
      const val = parseFloat(m[1].replace(/,/g, ''))
      if (val >= 1000 && val < 200000) { result.international = val; break }
    }
  }

  // Check if per-semester
  if (/per\s*semester|\/\s*semester|each\s*semester/i.test(tuitionText)) result.perSemester = true

  // If we found a per-semester amount, note it
  if (result.perSemester && result.domestic) result.note = `$${result.domestic.toLocaleString()} per semester`

  // If no labeled domestic found, try to find any dollar amount in tuition context
  if (!result.domestic) {
    const anyAmount = tuitionText.match(/(?:tuition|program\s*fee|total\s*cost)[\s\S]{0,50}?\$\s*([\d,]+(?:\.\d{2})?)/i)
    if (anyAmount) {
      const val = parseFloat(anyAmount[1].replace(/,/g, ''))
      if (val >= 500 && val < 100000) result.domestic = val
    }
  }

  return result
}

function parseDescription(sections: PageSections, programName: string): string | null {
  // Noise patterns to filter out
  const isBoilerplate = (text: string): boolean => {
    const l = text.toLowerCase()
    return l.includes('skip to') || l.includes('cookie') || l.includes('privacy') ||
      l.includes('we acknowledge') || l.includes('ancestral') || l.includes('indigenous land') ||
      l.includes('fee description') || l.includes('fee amount') ||
      /^(menu|search|apply|home|programs?|overview|admission|courses?|costs?|pathways?|contact)\b/i.test(l) ||
      /^\$([\d,]+)/.test(l) || // Starts with dollar amount
      /^(previous|next|submit|campus|international students|advising)/i.test(l) ||
      l.startsWith('©') || l.includes('all rights reserved') ||
      // Tab navigation lists
      /^(overview\s+admission|admission\s+requirements?\s+courses?\s+costs?)/i.test(l)
  }

  // Try overview section first
  if (sections.overview) {
    const paragraphs = sections.overview.split('\n\n')
      .map(p => p.trim().replace(/\s+/g, ' '))
      .filter(p => p.length > 60 && p.length < 600 && !isBoilerplate(p))
    if (paragraphs.length > 0) return paragraphs[0].slice(0, 500)
  }

  // Try full text — look for the first real content paragraph
  const allParagraphs = sections.full.split('\n\n')
    .map(p => p.trim().replace(/\s+/g, ' '))
    .filter(p =>
      p.length > 80 && p.length < 600 &&
      !isBoilerplate(p) &&
      // Must contain some sentence-like content (has periods or commas)
      (p.includes('.') || p.includes(',')) &&
      // Must not be mostly a list of links/items
      p.split('\n').length < 5
    )

  return allParagraphs[0]?.slice(0, 500) || null
}

function parseDuration(sections: PageSections): { months: number | null; note: string | null } {
  const text = sections.duration || sections.full.slice(0, 3000)

  // "2 years" / "4 semesters" / "12 months" / "36 weeks"
  const durMatch = text.match(/(?:duration|length|program\s*length)[:\s]*(\d+)\s*(months?|years?|semesters?|terms?|weeks?)/i)
    || text.match(/(\d+)[- ](year|month|semester|term|week)s?\s*(?:program|full[- ]time|part[- ]time|diploma|certificate)/i)
    || text.match(/(?:program|credential|diploma|certificate)[\s\S]{0,30}?(\d+)\s*(years?|months?|semesters?|weeks?)/i)
    || text.match(/(\d+)\s*(years?|months?|semesters?|weeks?)\s*(?:full[- ]time|duration|length)/i)

  if (durMatch) {
    const num = parseInt(durMatch[1])
    const unit = durMatch[2].toLowerCase()
    let months = num
    if (unit.startsWith('year')) months = num * 12
    else if (unit.startsWith('semester') || unit.startsWith('term')) months = num * 4
    else if (unit.startsWith('week')) months = Math.ceil(num / 4.3)

    if (months > 0 && months <= 96) {
      return { months, note: `${num} ${durMatch[2]}` }
    }
  }

  return { months: null, note: null }
}

// ---------------------------------------------------------------------------
// Supabase operations
// ---------------------------------------------------------------------------

async function enrichProgram(
  programId: string,
  parsed: {
    description: string | null
    duration: { months: number | null; note: string | null }
    requirements: ParsedRequirements
    tuition: ParsedTuition
  },
): Promise<{ updatedProgram: boolean; updatedReqs: boolean; updatedTuition: boolean }> {
  const result = { updatedProgram: false, updatedReqs: false, updatedTuition: false }

  // Update program
  const progUpdates: Record<string, any> = { last_verified_at: new Date().toISOString() }
  if (parsed.description) progUpdates.description = parsed.description
  if (parsed.duration.months) progUpdates.duration_months = parsed.duration.months

  const { error: progErr } = await supabase.from('programs').update(progUpdates).eq('id', programId)
  if (!progErr) result.updatedProgram = true

  // Upsert admission requirements
  const r = parsed.requirements
  const hasReqData = r.gpaMinimum || r.englishTestRequired || r.toeflMin || r.ieltsMin ||
    r.lorCount || r.sopRequired || r.workExpYears || r.otherRequirements.length > 0

  if (hasReqData) {
    const reqData: Record<string, any> = {
      program_id: programId,
      last_verified_at: new Date().toISOString(),
    }
    if (r.gpaMinimum) reqData.gpa_minimum = r.gpaMinimum
    if (r.lorCount) reqData.lor_count = r.lorCount
    if (r.sopRequired) reqData.sop_required = true
    if (r.englishTestRequired) reqData.english_test_required = 'required'
    if (r.englishTestTypes) reqData.english_test_types = r.englishTestTypes
    if (r.toeflMin) reqData.english_min_score = r.toeflMin
    if (r.workExpYears) reqData.work_exp_years_min = r.workExpYears
    if (r.otherRequirements.length > 0) {
      const otherStr = r.otherRequirements.join('; ')
      reqData.other_requirements = otherStr.slice(0, 500)
    }
    // Add GPA note as lor_notes (repurposing field for display context)
    if (r.gpaNote) reqData.lor_notes = `Grade requirement: ${r.gpaNote}`

    const { error } = await supabase
      .from('admission_requirements')
      .upsert(reqData, { onConflict: 'program_id' })
    if (!error) result.updatedReqs = true
  }

  // Upsert tuition
  const t = parsed.tuition
  if (t.domestic || t.international) {
    const tuitionData: Record<string, any> = {
      program_id: programId,
      currency: 'CAD',
      academic_year: '2025-2026',
      last_verified_at: new Date().toISOString(),
    }
    if (t.domestic) tuitionData.total_tuition = t.perSemester ? t.domestic * 2 : t.domestic
    if (t.perSemester && t.domestic) {
      tuitionData.semester_1_tuition = t.domestic
      tuitionData.semester_2_tuition = t.domestic
    }
    if (t.note) tuitionData.per_semester_note = t.note

    const { error } = await supabase
      .from('tuition')
      .upsert(tuitionData, { onConflict: 'program_id' })
    if (!error) result.updatedTuition = true
  }

  return result
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('🧠 ScholarPath — Smart Program Enrichment\n')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY RUN'}`)
  console.log('='.repeat(60))

  // Get schools from DB
  let schoolQuery = supabase.from('schools').select('id, name, state_province').eq('country', 'CA').order('name')
  if (provinceFilter) schoolQuery = schoolQuery.in('state_province', provinceFilter)

  const { data: schools } = await schoolQuery

  let filteredSchools = schools || []
  if (schoolFilter) {
    const lower = schoolFilter.toLowerCase()
    filteredSchools = filteredSchools.filter(s => s.name.toLowerCase().includes(lower))
  }

  console.log(`  Schools to process: ${filteredSchools.length}`)

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    locale: 'en-CA',
  })
  const page = await context.newPage()

  let totalProcessed = 0
  let totalDescriptions = 0
  let totalRequirements = 0
  let totalTuition = 0
  let totalDuration = 0

  for (const school of filteredSchools) {
    // Get programs for this school
    let progQuery = supabase
      .from('programs')
      .select('id, name, admissions_url, description')
      .eq('school_id', school.id)
      .eq('is_published', true)
      .not('admissions_url', 'is', null)
      .order('name')
      .limit(maxPerSchool)

    if (skipHasData) {
      progQuery = progQuery.or('description.is.null,description.eq.')
    }

    const { data: programs } = await progQuery

    if (!programs || programs.length === 0) continue

    console.log(`\n📋 ${school.name} (${school.state_province}) — ${programs.length} programs`)

    let schoolDescs = 0, schoolReqs = 0, schoolTuition = 0, schoolDur = 0

    for (const prog of programs) {
      if (!prog.admissions_url) continue

      process.stdout.write('.')
      const sections = await extractPageSections(page, prog.admissions_url)

      if (!sections || sections.full.length < 100) {
        process.stdout.write('x')
        continue
      }

      const description = parseDescription(sections, prog.name)
      const duration = parseDuration(sections)
      const requirements = parseRequirements(sections)
      const tuition = parseTuition(sections)

      if (description) schoolDescs++
      if (requirements.gpaMinimum || requirements.englishTestRequired || requirements.otherRequirements.length > 0) schoolReqs++
      if (tuition.domestic || tuition.international) schoolTuition++
      if (duration.months) schoolDur++

      totalProcessed++

      if (applyMode) {
        await enrichProgram(prog.id, { description, duration, requirements, tuition })
      } else if (totalProcessed <= 10) {
        // Show sample in dry run
        console.log(`\n    ${prog.name}:`)
        if (description) console.log(`      Desc: ${description.slice(0, 80)}...`)
        if (requirements.gpaMinimum) console.log(`      GPA: ${requirements.gpaMinimum} (${requirements.gpaNote})`)
        if (requirements.englishTestTypes) console.log(`      English: ${requirements.englishTestTypes}`)
        if (requirements.otherRequirements.length) console.log(`      Other: ${requirements.otherRequirements.join('; ')}`)
        if (tuition.domestic) console.log(`      Tuition: $${tuition.domestic.toLocaleString()} CAD`)
        if (duration.months) console.log(`      Duration: ${duration.months} months (${duration.note})`)
      }

      await sleep(400)
    }

    totalDescriptions += schoolDescs
    totalRequirements += schoolReqs
    totalTuition += schoolTuition
    totalDuration += schoolDur

    console.log(` → ${schoolDescs} descs, ${schoolReqs} reqs, ${schoolTuition} tuition, ${schoolDur} duration`)
  }

  await browser.close()

  console.log('\n' + '='.repeat(60))
  console.log('📊 Summary:')
  console.log(`  Programs processed: ${totalProcessed}`)
  console.log(`  Descriptions: ${totalDescriptions}`)
  console.log(`  Requirements: ${totalRequirements}`)
  console.log(`  Tuition: ${totalTuition}`)
  console.log(`  Duration: ${totalDuration}`)
  if (!applyMode) console.log('\n💡 Run with --apply to write to Supabase.')
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
