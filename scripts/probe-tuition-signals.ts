#!/usr/bin/env tsx
/**
 * Diagnostic probe — recon ONLY. Does not write to DB, does not enrich.
 *
 * For each of the top 12 gap schools, pulls one sample program with NO
 * tuition/reqs data, fetches its admissions_url with Playwright, and reports
 * whether tuition/requirement signals are present inline or one hop away.
 *
 * Usage: npx tsx scripts/probe-tuition-signals.ts
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { chromium, Browser, Page } from 'playwright'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

const PER_PAGE_TIMEOUT = 30_000

const TARGET_SCHOOLS = [
  'University of Waterloo',
  'Simon Fraser University',
  'Conestoga College',
  'Seneca Polytechnic',
  'Humber Polytechnic',
  'University of Toronto',
  'Georgian College',
  'Fanshawe College',
  'Algonquin College',
  'BCIT',
  'George Brown College',
  'St. Clair College',
]

interface ProbeRow {
  school: string
  url: string | null
  inline$: string
  inlineReqs: string
  feesLink: string
  reqsLink: string
  pdf: string
  twoHop$Count: string
  verdict: string
}

interface SamplePick {
  school: string
  program_name: string | null
  url: string | null
}

async function pickSampleProgram(schoolName: string): Promise<SamplePick> {
  // Try a few name variants — Supabase schema joins program -> school by school_id
  const variants = [schoolName]
  if (schoolName === 'BCIT') variants.push('British Columbia Institute of Technology')
  if (schoolName === 'St. Clair College') variants.push('St Clair College', 'Saint Clair College')

  for (const v of variants) {
    const { data: schools } = await supabase
      .from('schools')
      .select('id, name')
      .ilike('name', `%${v}%`)
      .limit(5)

    if (!schools || schools.length === 0) continue

    for (const s of schools) {
      const { data: programs, error } = await supabase
        .from('programs')
        .select(
          'id, name, admissions_url, tuition(total_tuition, semester_1_tuition), admission_requirements(gpa_minimum, other_requirements)'
        )
        .eq('school_id', s.id)
        .not('admissions_url', 'is', null)
        .limit(100)

      if (error) {
        console.error('   query error:', error.message)
        continue
      }
      if (!programs || programs.length === 0) continue

      const isMissing = (p: any) => {
        const t = Array.isArray(p.tuition) ? p.tuition[0] : p.tuition
        const r = Array.isArray(p.admission_requirements)
          ? p.admission_requirements[0]
          : p.admission_requirements
        const noTuition = !t || (!t.total_tuition && !t.semester_1_tuition)
        const noReqs = !r || (!r.gpa_minimum && !r.other_requirements)
        return noTuition && noReqs && p.admissions_url
      }

      const missing = programs.find(isMissing)
      if (missing) {
        return { school: schoolName, program_name: missing.name, url: missing.admissions_url }
      }
      if (programs[0]?.admissions_url) {
        return {
          school: schoolName,
          program_name: programs[0].name,
          url: programs[0].admissions_url,
        }
      }
    }
  }
  return { school: schoolName, program_name: null, url: null }
}

interface PageSignals {
  inlineDollar: boolean
  inlineReqs: boolean
  feesLink: string | null
  reqsLink: string | null
  pdfLink: string | null
  distinctDollarCount: number
  error?: string
}

async function analyzePage(browser: Browser, url: string): Promise<PageSignals> {
  const ctx = await browser.newContext({ userAgent: UA })
  const page = await ctx.newPage()
  page.setDefaultTimeout(PER_PAGE_TIMEOUT)
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: PER_PAGE_TIMEOUT })
    // small settle
    await page.waitForTimeout(1500)

    const result = await page.evaluate(() => {
      const bodyText = document.body?.innerText || ''
      const dollarMatches = bodyText.match(/\$[\d,]+(?:\.\d{2})?/g) || []
      const distinct = Array.from(new Set(dollarMatches))
      const inlineDollar = dollarMatches.length > 0

      const lower = bodyText.toLowerCase()
      const reqKeywords = ['admission requirement', 'prerequisite', 'grade 12']
      let inlineReqs = false
      for (const kw of reqKeywords) {
        const idx = lower.indexOf(kw)
        if (idx >= 0) {
          // require ~80 chars after
          if (lower.length - idx > 80) {
            inlineReqs = true
            break
          }
        }
      }

      const anchors = Array.from(document.querySelectorAll('a')) as HTMLAnchorElement[]
      const feeRe = /fee|tuition|cost/i
      const reqRe = /admission|requirement|prerequisite/i

      let feesLink: string | null = null
      let reqsLink: string | null = null
      let pdfLink: string | null = null

      for (const a of anchors) {
        const href = a.href || ''
        const text = (a.textContent || '').trim()
        if (!href || href.startsWith('javascript:')) continue
        if (!feesLink && (feeRe.test(href) || feeRe.test(text))) feesLink = href
        if (!reqsLink && (reqRe.test(href) || reqRe.test(text))) reqsLink = href
        if (
          !pdfLink &&
          /\.pdf($|\?)/i.test(href) &&
          (feeRe.test(href) || feeRe.test(text))
        )
          pdfLink = href
      }

      return {
        inlineDollar,
        inlineReqs,
        feesLink,
        reqsLink,
        pdfLink,
        distinctDollarCount: distinct.length,
      }
    })

    return result as PageSignals
  } catch (e: any) {
    return {
      inlineDollar: false,
      inlineReqs: false,
      feesLink: null,
      reqsLink: null,
      pdfLink: null,
      distinctDollarCount: 0,
      error: e?.message || String(e),
    }
  } finally {
    await ctx.close()
  }
}

async function countDollarsOnPage(browser: Browser, url: string): Promise<number | 'err'> {
  const ctx = await browser.newContext({ userAgent: UA })
  const page = await ctx.newPage()
  page.setDefaultTimeout(PER_PAGE_TIMEOUT)
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: PER_PAGE_TIMEOUT })
    await page.waitForTimeout(1500)
    const n = await page.evaluate(() => {
      const t = document.body?.innerText || ''
      const m = t.match(/\$[\d,]+(?:\.\d{2})?/g) || []
      return new Set(m).size
    })
    return n
  } catch {
    return 'err'
  } finally {
    await ctx.close()
  }
}

function verdictFor(s: PageSignals, twoHop: number | 'err' | null): string {
  if (s.error) return 'timeout'
  if (s.inlineDollar && s.inlineReqs) return '2hop-LLM (inline-rich)'
  if (typeof twoHop === 'number' && twoHop >= 2) return '2hop-LLM'
  if (s.feesLink || s.reqsLink) return 'template-scraper'
  if (s.pdfLink) return 'template-scraper (PDF)'
  return 'unscrapable'
}

function trunc(s: string | null, n = 60): string {
  if (!s) return '—'
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}

async function main() {
  console.log('Probe starting — picking sample programs from Supabase...\n')

  const picks: SamplePick[] = []
  for (const school of TARGET_SCHOOLS) {
    const pick = await pickSampleProgram(school)
    picks.push(pick)
    console.log(
      `  ${school.padEnd(32)} → ${pick.url ? trunc(pick.url, 70) : 'NO URL FOUND'}`
    )
  }

  console.log('\nLaunching Playwright...\n')
  const browser = await chromium.launch({ headless: true })

  const rows: ProbeRow[] = []

  for (const pick of picks) {
    process.stdout.write(`Probing ${pick.school}... `)
    if (!pick.url) {
      rows.push({
        school: pick.school,
        url: null,
        inline$: '—',
        inlineReqs: '—',
        feesLink: '—',
        reqsLink: '—',
        pdf: '—',
        twoHop$Count: '—',
        verdict: 'no-sample',
      })
      console.log('no sample url')
      continue
    }

    const sig = await analyzePage(browser, pick.url)
    let twoHop: number | 'err' | null = null
    if (sig.feesLink && !sig.error) {
      process.stdout.write('hop2... ')
      twoHop = await countDollarsOnPage(browser, sig.feesLink)
    }

    rows.push({
      school: pick.school,
      url: pick.url,
      inline$: sig.error ? 'ERR' : sig.inlineDollar ? 'Y' : 'N',
      inlineReqs: sig.error ? 'ERR' : sig.inlineReqs ? 'Y' : 'N',
      feesLink: trunc(sig.feesLink, 50),
      reqsLink: trunc(sig.reqsLink, 50),
      pdf: trunc(sig.pdfLink, 40),
      twoHop$Count: twoHop === null ? '—' : twoHop === 'err' ? 'err' : String(twoHop),
      verdict: verdictFor(sig, twoHop),
    })
    console.log(sig.error ? `timeout (${sig.error.slice(0, 40)})` : 'ok')
  }

  await browser.close()

  // Print markdown table
  console.log('\n\n## Probe Results\n')
  console.log(
    '| school | inline_$ | inline_reqs | fees_link | reqs_link | pdf | 2hop_$_count | verdict |'
  )
  console.log(
    '|---|---|---|---|---|---|---|---|'
  )
  for (const r of rows) {
    console.log(
      `| ${r.school} | ${r.inline$} | ${r.inlineReqs} | ${r.feesLink} | ${r.reqsLink} | ${r.pdf} | ${r.twoHop$Count} | ${r.verdict} |`
    )
  }
  console.log('\n## Sample URLs probed\n')
  for (const r of rows) {
    console.log(`- **${r.school}**: ${r.url || 'none'}`)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
