#!/usr/bin/env tsx

/**
 * LLM-powered program enrichment using Claude + Playwright.
 *
 * For each program missing tuition or requirements, fetches the college
 * program page with Playwright, sends the page text to Claude, and gets
 * back structured JSON with tuition, requirements, and duration.
 *
 * Much more accurate than regex — Claude understands varied page layouts,
 * tables, accordions, and natural language requirements.
 *
 * Cost: ~$0.01-0.03 per program (using Haiku for cost efficiency).
 *
 * Usage:
 *   npx tsx scripts/enrich-with-llm.ts                          # dry-run
 *   npx tsx scripts/enrich-with-llm.ts --apply                  # write to Supabase
 *   npx tsx scripts/enrich-with-llm.ts --school "BCIT"          # single school
 *   npx tsx scripts/enrich-with-llm.ts --province ON            # by province
 *   npx tsx scripts/enrich-with-llm.ts --max 20                 # max per school
 *   npx tsx scripts/enrich-with-llm.ts --missing tuition        # only missing tuition
 *   npx tsx scripts/enrich-with-llm.ts --missing requirements   # only missing requirements
 *   npx tsx scripts/enrich-with-llm.ts --model sonnet           # use Sonnet instead of Haiku
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import Anthropic from '@anthropic-ai/sdk'
import { chromium, Page } from 'playwright'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const anthropicApiKey = process.env.ANTHROPIC_API_KEY
if (!anthropicApiKey) {
  console.error('❌ ANTHROPIC_API_KEY not found in .env.local')
  console.error('   Add it: echo "ANTHROPIC_API_KEY=sk-ant-..." >> .env.local')
  process.exit(1)
}
const anthropic = new Anthropic({ apiKey: anthropicApiKey })

const args = process.argv.slice(2)
function getArg(flag: string): string | undefined {
  const idx = args.indexOf(flag)
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : undefined
}

const applyMode = args.includes('--apply')
const provinceFilter = getArg('--province')?.split(',')
const schoolFilter = getArg('--school')
const maxPerSchool = parseInt(getArg('--max') || '30', 10)
const missingFilter = getArg('--missing') // 'tuition', 'requirements', or both
const modelChoice = getArg('--model') || 'haiku'
const universitiesCohort = args.includes('--universities')
const excludeUnpublished = args.includes('--exclude-unpublished') || universitiesCohort

const UNIVERSITY_COHORT = [
  'University of Calgary',
  'University of Waterloo',
  'University of Toronto',
  'Simon Fraser University',
  'University of Windsor',
  'Toronto Metropolitan University',
  'Dalhousie University',
  'University of Saskatchewan',
]

const MODEL_MAP: Record<string, string> = {
  haiku: 'claude-haiku-4-5-20251001',
  sonnet: 'claude-sonnet-4-5-20250514',
}
const modelId = MODEL_MAP[modelChoice] || MODEL_MAP.haiku

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// Extraction prompt
// ---------------------------------------------------------------------------
const EXTRACTION_PROMPT = `You are extracting structured program information from a Canadian college/university program page. Extract ONLY what is explicitly stated on the page — do not guess or infer.

Return a JSON object with these fields (use null for anything not found):

{
  "tuition_domestic": <number|null>,       // Annual or total domestic tuition in CAD (just the number, no $ sign)
  "tuition_international": <number|null>,  // Annual or total international tuition in CAD
  "tuition_per_semester": <number|null>,   // Per-semester tuition if listed that way
  "tuition_notes": <string|null>,          // Any important tuition context (e.g., "per semester", "Year 1 only", "does not include fees")
  "gpa_minimum": <number|null>,            // Minimum GPA on 4.0 scale. Convert if needed: 65%→2.0, 70%→2.7, 75%→3.0, 80%→3.5, 85%→3.7, 90%→4.0
  "english_tests": <string[]|null>,        // English proficiency tests accepted (e.g., ["IELTS", "TOEFL", "Duolingo"])
  "ielts_min": <number|null>,              // Minimum IELTS overall band score
  "toefl_min": <number|null>,              // Minimum TOEFL iBT score
  "required_courses": <string[]|null>,     // High school or prerequisite courses (e.g., ["Grade 12 English", "Grade 12 Math"])
  "other_requirements": <string[]|null>,   // Other requirements (e.g., ["Portfolio", "Criminal record check", "First Aid certificate"])
  "duration_months": <number|null>,        // Program duration in months
  "duration_semesters": <number|null>,     // Program duration in semesters
  "description": <string|null>,            // 1-3 sentence program description (only if clearly present, skip navigation/boilerplate)
  "format": <string|null>                  // "full-time", "part-time", "online", or "hybrid"
}

Important:
- Dollar amounts should be numbers only (e.g., 5400.00 not "$5,400.00")
- For GPA, convert percentages to 4.0 scale using the mapping above
- If multiple tuition amounts exist (Year 1, Year 2), use the first year / lowest
- If tuition is listed per semester, put it in tuition_per_semester AND calculate approximate annual (x2) in tuition_domestic
- Return ONLY the JSON object, no markdown fences or explanation`

// ---------------------------------------------------------------------------
// Fetch page text with Playwright
// ---------------------------------------------------------------------------
// Per-page innerText slice cap. When 2-hop runs we use PRIMARY_CAP + SECONDARY_CAP
// for each page individually so the combined budget is predictable.
const INNERTEXT_CAP = 25000          // single-page mode
const PRIMARY_CAP = 15000            // primary page when 2-hop runs
const SECONDARY_CAP = 15000          // secondary fees page when 2-hop runs

async function fetchPageText(page: Page, url: string): Promise<string | null> {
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

  // Remove noise elements and get text
  const text = await page.evaluate((cap: number) => {
    const removeSelectors = 'nav, header, footer, .nav, .header, .footer, [role="navigation"], script, style, noscript, .cookie-banner, .chat-widget'
    document.querySelectorAll(removeSelectors).forEach(el => el.remove())
    return (document.body?.innerText || '').slice(0, cap)
  }, INNERTEXT_CAP)

  return text && text.length > 100 ? text : null
}

// ---------------------------------------------------------------------------
// 2-hop tuition/fees link fetch
// ---------------------------------------------------------------------------
function registeredDomain(host: string): string {
  // Best-effort "registered domain" — last 2 labels, or last 3 for known ccTLD SLDs.
  const parts = host.toLowerCase().split('.')
  if (parts.length <= 2) return host.toLowerCase()
  const slds = new Set(['co', 'ac', 'edu', 'gov', 'org', 'net', 'on', 'bc', 'ab', 'qc'])
  if (parts.length >= 3 && slds.has(parts[parts.length - 2])) {
    return parts.slice(-3).join('.')
  }
  return parts.slice(-2).join('.')
}

function sameSiteOrSameRegistered(a: string, b: string): boolean {
  try {
    const ha = new URL(a).hostname
    const hb = new URL(b).hostname
    if (ha === hb) return true
    return registeredDomain(ha) === registeredDomain(hb)
  } catch {
    return false
  }
}

/** Find a tuition/fees/cost link on the current page and return absolute URL or null. */
async function findTuitionLink(page: Page, baseUrl: string): Promise<string | null> {
  try {
    const link = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a')) as HTMLAnchorElement[]
      const re = /tuition|fees|cost/i
      for (const a of anchors) {
        const href = a.getAttribute('href') || ''
        if (!href) continue
        if (/^(mailto:|javascript:|#)/i.test(href.trim())) continue
        if (href.trim().startsWith('#')) continue
        const text = (a.innerText || a.textContent || '').trim()
        if (re.test(href) || re.test(text)) {
          // Resolve to absolute
          try {
            return new URL(href, document.baseURI).toString()
          } catch {
            return null
          }
        }
      }
      return null
    })
    if (!link) return null
    if (!sameSiteOrSameRegistered(link, baseUrl)) return null
    return link
  } catch {
    return null
  }
}

/**
 * After loading the program page, look for a tuition/fees link. If found and
 * same-site, fetch it and return its innerText (capped). Otherwise null.
 */
async function fetchTwoHopText(
  page: Page,
  programUrl: string,
): Promise<{ text: string | null; followedUrl: string | null }> {
  const link = await findTuitionLink(page, programUrl)
  if (!link) return { text: null, followedUrl: null }
  const secondary = await fetchPageText(page, link)
  return { text: secondary, followedUrl: link }
}

// ---------------------------------------------------------------------------
// Regex pre-pass: look for $ amounts near tuition/fee keywords
// ---------------------------------------------------------------------------
const TUITION_KEYWORDS_RE = /tuition|fees?|cost|per (year|semester|term)|annual/i
const DOLLAR_RE = /\$\s?([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{3,6})(?:\.[0-9]{2})?/g

interface RegexHit {
  amount: number
  context: string
}

function regexTuitionPrePass(text: string): RegexHit | null {
  if (!text) return null
  const lines = text.split(/\n+/)
  let best: RegexHit | null = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!TUITION_KEYWORDS_RE.test(line) && (i === 0 || !TUITION_KEYWORDS_RE.test(lines[i - 1]))) {
      continue
    }
    DOLLAR_RE.lastIndex = 0
    let m: RegExpExecArray | null
    while ((m = DOLLAR_RE.exec(line)) !== null) {
      const raw = m[1].replace(/,/g, '')
      const amount = parseFloat(raw)
      if (!Number.isFinite(amount)) continue
      if (amount < 500 || amount > 100000) continue
      // Prefer larger amounts (usually the total/annual tuition rather than per-credit fees)
      if (!best || amount > best.amount) {
        best = { amount, context: line.trim().slice(0, 200) }
      }
    }
  }
  return best
}

// ---------------------------------------------------------------------------
// Extract structured data via Claude
// ---------------------------------------------------------------------------
interface ExtractedData {
  tuition_domestic: number | null
  tuition_international: number | null
  tuition_per_semester: number | null
  tuition_notes: string | null
  gpa_minimum: number | null
  english_tests: string[] | null
  ielts_min: number | null
  toefl_min: number | null
  required_courses: string[] | null
  other_requirements: string[] | null
  duration_months: number | null
  duration_semesters: number | null
  description: string | null
  format: string | null
}

async function extractWithLLM(
  pageText: string,
  programName: string,
  schoolName: string,
  retries = 0,
): Promise<ExtractedData | null> {
  try {
    const response = await anthropic.messages.create({
      model: modelId,
      max_tokens: 1024,
      messages: [
        {
          role: 'user',
          content: `Program: "${programName}" at ${schoolName}\n\nPage content:\n${pageText}`,
        },
      ],
      system: EXTRACTION_PROMPT,
    })

    const text = response.content[0].type === 'text' ? response.content[0].text : ''

    // Parse JSON — extract first {...} block, handling markdown fences or surrounding text
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (!jsonMatch) return null
    const data = JSON.parse(jsonMatch[0]) as ExtractedData

    // Validate basic sanity
    if (data.tuition_domestic && (data.tuition_domestic < 100 || data.tuition_domestic > 200000)) {
      data.tuition_domestic = null
    }
    if (data.tuition_international && (data.tuition_international < 100 || data.tuition_international > 200000)) {
      data.tuition_international = null
    }
    if (data.gpa_minimum && (data.gpa_minimum < 0 || data.gpa_minimum > 4.0)) {
      data.gpa_minimum = null
    }

    return data
  } catch (err: any) {
    if (err?.status === 429 && retries < 3) {
      // Rate limited — wait and retry (max 3 attempts)
      console.log(` [rate-limited, retry ${retries + 1}/3, waiting 30s]`)
      await sleep(30000)
      return extractWithLLM(pageText, programName, schoolName, retries + 1)
    }
    console.log(`\n    ✗ LLM error: ${err?.message || err?.status || err}`)
    return null
  }
}

// ---------------------------------------------------------------------------
// Upsert to Supabase
// ---------------------------------------------------------------------------
async function upsertData(
  programId: string,
  data: ExtractedData,
  sourceUrl: string,
): Promise<{ tuition: boolean; requirements: boolean; duration: boolean; description: boolean }> {
  const result = { tuition: false, requirements: false, duration: false, description: false }

  // Tuition
  const hasTuition = data.tuition_domestic || data.tuition_international || data.tuition_per_semester
  if (hasTuition) {
    const totalTuition = data.tuition_domestic || data.tuition_international ||
      (data.tuition_per_semester ? data.tuition_per_semester * 2 : null)

    const tuitionData: Record<string, any> = {
      program_id: programId,
      currency: 'CAD',
      academic_year: '2025-2026',
      source_url: sourceUrl,
      last_verified_at: new Date().toISOString(),
    }
    if (totalTuition) tuitionData.total_tuition = totalTuition
    if (data.tuition_per_semester) {
      tuitionData.semester_1_tuition = data.tuition_per_semester
      tuitionData.per_semester_note = data.tuition_notes || null
    }

    const { error } = await supabase.from('tuition').upsert(tuitionData, { onConflict: 'program_id' })
    if (!error) result.tuition = true
  }

  // Admission requirements
  const hasReqs = data.gpa_minimum || data.english_tests?.length || data.required_courses?.length || data.other_requirements?.length
  if (hasReqs) {
    const reqData: Record<string, any> = {
      program_id: programId,
      last_verified_at: new Date().toISOString(),
    }

    if (data.gpa_minimum) reqData.gpa_minimum = data.gpa_minimum

    if (data.english_tests?.length) {
      reqData.english_test_required = 'required'
      reqData.english_test_types = data.english_tests.join(', ')
      if (data.ielts_min || data.toefl_min) {
        reqData.english_min_score = data.toefl_min || (data.ielts_min ? data.ielts_min : null)
      }
    }

    const otherParts: string[] = []
    if (data.required_courses?.length) {
      otherParts.push('Prerequisites: ' + data.required_courses.join(', '))
    }
    if (data.other_requirements?.length) {
      otherParts.push(...data.other_requirements)
    }
    if (otherParts.length > 0) {
      reqData.other_requirements = otherParts.join('\n').slice(0, 2000)
    }

    const { error } = await supabase.from('admission_requirements').upsert(reqData, { onConflict: 'program_id' })
    if (!error) result.requirements = true
  }

  // Duration — update program directly
  if (data.duration_months || data.duration_semesters) {
    const updates: Record<string, any> = {}
    if (data.duration_months) updates.duration_months = data.duration_months
    if (data.duration_semesters) updates.duration_semesters = data.duration_semesters
    if (data.format) updates.format = data.format

    const { error } = await supabase.from('programs').update(updates).eq('id', programId)
    if (!error) result.duration = true
  }

  // Description — only update if program has no existing description
  if (data.description && data.description.length > 30) {
    const { data: existing } = await supabase.from('programs')
      .select('description')
      .eq('id', programId)
      .single()
    if (!existing?.description) {
      const { error } = await supabase.from('programs')
        .update({ description: data.description })
        .eq('id', programId)
      if (!error) result.description = true
    }
  }

  return result
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('🧠 ScholarPath — LLM-Powered Enrichment\n')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  console.log(`  Model: ${modelId}`)
  if (schoolFilter) console.log(`  School: ${schoolFilter}`)
  if (provinceFilter) console.log(`  Province filter: not available (no province column)`)
  if (missingFilter) console.log(`  Missing: ${missingFilter}`)
  console.log(`  Max per school: ${maxPerSchool}`)
  console.log('============================================================\n')

  // Load schools
  const { data: schools } = await supabase.from('schools').select('id, name')

  if (!schools || schools.length === 0) {
    console.log('No schools found.')
    return
  }

  const filteredSchools = schools.filter(s => {
    if (universitiesCohort) {
      return UNIVERSITY_COHORT.some(n => s.name.toLowerCase() === n.toLowerCase())
    }
    return !schoolFilter || s.name.toLowerCase().includes(schoolFilter.toLowerCase())
  })

  console.log(`  Schools to process: ${filteredSchools.length}\n`)

  // Launch browser
  const browser = await chromium.launch({ headless: true })
  try {
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    locale: 'en-CA',
  })
  const page = await context.newPage()

  let totalStats = { processed: 0, tuition: 0, requirements: 0, duration: 0, description: 0, skipped: 0, failed: 0 }
  let totalCost = 0
  // Yield counters (step 3)
  let regexHits = 0
  let llmHits = 0
  let twoHopFollowed = 0
  let twoHopContributed = 0 // regex hit came from the 2-hop page only

  for (const school of filteredSchools) {
    // Get programs missing data for this school
    let progQuery = supabase
      .from('programs')
      .select(`
        id, name, slug, description, duration_months, admissions_url,
        tuition!left(program_id, total_tuition),
        admission_requirements!left(program_id, gpa_minimum, other_requirements)
      `)
      .eq('school_id', school.id)
      .not('admissions_url', 'is', null)

    if (excludeUnpublished) {
      progQuery = progQuery.eq('tuition_unpublished', false)
    }

    let { data: programs, error: progErr } = await progQuery
    if (progErr && /tuition_unpublished/i.test(progErr.message)) {
      // Column doesn't exist yet — retry without the filter
      const retry = await supabase
        .from('programs')
        .select(`
          id, name, slug, description, duration_months, admissions_url,
          tuition!left(program_id, total_tuition),
          admission_requirements!left(program_id, gpa_minimum, other_requirements)
        `)
        .eq('school_id', school.id)
        .not('admissions_url', 'is', null)
      programs = retry.data
    }

    if (!programs || programs.length === 0) continue

    // Filter to programs with real URLs (>40 chars) missing data
    const needsEnrichment = programs.filter(p => {
      const url = p.admissions_url || ''
      if (url.length < 40) return false // skip domain-only URLs

      const hasTuition = p.tuition && (p.tuition as any).total_tuition
      const hasReqs = p.admission_requirements &&
        ((p.admission_requirements as any).gpa_minimum || (p.admission_requirements as any).other_requirements)

      if (missingFilter === 'tuition') return !hasTuition
      if (missingFilter === 'requirements') return !hasReqs
      return !hasTuition || !hasReqs
    })

    if (needsEnrichment.length === 0) continue

    const toProcess = needsEnrichment.slice(0, maxPerSchool)
    console.log(`📋 ${school.name} — ${toProcess.length}/${needsEnrichment.length} programs`)

    for (const prog of toProcess) {
      const url = prog.admissions_url
      if (!url) {
        totalStats.skipped++
        continue
      }

      // Fetch page text
      const primaryText = await fetchPageText(page, url)
      if (!primaryText) {
        if (totalStats.failed < 5) console.log(`\n    ✗ No content from: ${url}`)
        process.stdout.write('x')
        totalStats.failed++
        continue
      }

      // Try 2-hop: find a tuition/fees/cost link on this page and fetch it
      const { text: secondaryText, followedUrl } = await fetchTwoHopText(page, url)
      if (followedUrl) twoHopFollowed++
      const pageText = secondaryText
        ? `${primaryText.slice(0, PRIMARY_CAP)}\n\n---\n[Fees page: ${followedUrl}]\n${secondaryText.slice(0, SECONDARY_CAP)}`
        : primaryText

      // Regex pre-pass — run on each page independently so we can attribute
      // 2-hop contribution accurately. Skip the LLM call when either page hits.
      const primaryRegex = regexTuitionPrePass(primaryText)
      const secondaryRegex = secondaryText ? regexTuitionPrePass(secondaryText) : null
      const regexHit = primaryRegex || secondaryRegex
      if (secondaryRegex && !primaryRegex) twoHopContributed++

      let extracted: ExtractedData | null = null
      if (regexHit) {
        regexHits++
        // Synthesize an ExtractedData shaped result from the regex hit.
        // Leave everything else null — requirements will still run via LLM
        // only when missingFilter !== 'tuition'. For now, since the original
        // script also extracts requirements in one pass, if the program also
        // needs requirements we still call the LLM but pass the text.
        const hasReqsAlready =
          (prog.admission_requirements as any)?.gpa_minimum ||
          (prog.admission_requirements as any)?.other_requirements
        if (hasReqsAlready || missingFilter === 'tuition') {
          extracted = {
            tuition_domestic: regexHit.amount,
            tuition_international: null,
            tuition_per_semester: null,
            tuition_notes: `regex: "${regexHit.context}"`,
            gpa_minimum: null,
            english_tests: null,
            ielts_min: null,
            toefl_min: null,
            required_courses: null,
            other_requirements: null,
            duration_months: null,
            duration_semesters: null,
            description: null,
            format: null,
          }
        } else {
          // Still need reqs — fall through to LLM but we already have tuition,
          // which the LLM will likely also find (that's fine).
          extracted = await extractWithLLM(pageText, prog.name, school.name)
          if (extracted && !extracted.tuition_domestic && !extracted.tuition_international) {
            extracted.tuition_domestic = regexHit.amount
            extracted.tuition_notes = (extracted.tuition_notes || '') + ` regex:${regexHit.amount}`
          }
        }
      } else {
        extracted = await extractWithLLM(pageText, prog.name, school.name)
        if (extracted && (extracted.tuition_domestic || extracted.tuition_international)) {
          llmHits++
        }
      }
      if (!extracted) {
        console.log(`\n    ✗ LLM extraction failed for: ${prog.name}`)
        process.stdout.write('x')
        totalStats.failed++
        continue
      }

      // Estimate cost (rough: ~2k input tokens + 500 output tokens for Haiku)
      const inputTokens = Math.ceil(pageText.length / 4) + 200 // prompt overhead
      const outputTokens = 500
      if (modelChoice === 'haiku') {
        totalCost += (inputTokens * 0.80 + outputTokens * 4.00) / 1_000_000
      } else {
        totalCost += (inputTokens * 3.00 + outputTokens * 15.00) / 1_000_000
      }

      totalStats.processed++

      const hasData = extracted.tuition_domestic || extracted.tuition_international ||
        extracted.gpa_minimum || extracted.english_tests?.length ||
        extracted.required_courses?.length || extracted.other_requirements?.length

      if (!hasData && !extracted.duration_months && !extracted.description) {
        process.stdout.write('-')
        continue
      }

      if (applyMode) {
        const result = await upsertData(prog.id, extracted, url)
        if (result.tuition) totalStats.tuition++
        if (result.requirements) totalStats.requirements++
        if (result.duration) totalStats.duration++
        if (result.description) totalStats.description++
        process.stdout.write('.')
      } else {
        // Dry-run: show sample output
        process.stdout.write('.')
        if (totalStats.processed <= 5) {
          console.log(`\n    ${prog.name}:`)
          if (extracted.tuition_domestic) console.log(`      Tuition: $${extracted.tuition_domestic}`)
          if (extracted.tuition_international) console.log(`      Intl: $${extracted.tuition_international}`)
          if (extracted.gpa_minimum) console.log(`      GPA: ${extracted.gpa_minimum}`)
          if (extracted.english_tests?.length) console.log(`      English: ${extracted.english_tests.join(', ')}`)
          if (extracted.required_courses?.length) console.log(`      Prereqs: ${extracted.required_courses.join(', ')}`)
          if (extracted.other_requirements?.length) console.log(`      Other: ${extracted.other_requirements.join(', ')}`)
          if (extracted.duration_months) console.log(`      Duration: ${extracted.duration_months} months`)
        }
      }

      // Small delay between API calls to be respectful
      await sleep(500)
    }

    console.log()
  }

  console.log('\n============================================================')
  console.log('📊 Summary:')
  console.log(`  Programs processed: ${totalStats.processed}`)
  console.log(`  Tuition extracted: ${totalStats.tuition}`)
  console.log(`  Requirements extracted: ${totalStats.requirements}`)
  console.log(`  Duration extracted: ${totalStats.duration}`)
  console.log(`  Descriptions extracted: ${totalStats.description}`)
  console.log(`  Failed/no URL: ${totalStats.failed + totalStats.skipped}`)
  console.log(`  Estimated cost: $${totalCost.toFixed(2)}`)
  console.log('')
  console.log(`  regex_hit=${regexHits} llm_hit=${llmHits} 2hop_followed=${twoHopFollowed} 2hop_contributed=${twoHopContributed} total_found=${totalStats.tuition}`)

  if (!applyMode) {
    console.log('\n💡 Run with --apply to write to Supabase.')
  }

  } finally {
    await browser.close()
  }
}

main().catch(console.error)
