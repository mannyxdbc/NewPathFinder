#!/usr/bin/env tsx

/**
 * Post-mortem on the LLM enrichment pass (scripts/enrich-with-llm.ts).
 *
 * Goal: explain why the previous run only yielded 393/1888 tuition records
 * (~21%) and 794/1888 requirements (~42%). Samples 50 programs that were
 * targeted by enrichment but still have NO tuition row, fetches their
 * admissions_url with Playwright, and classifies the root cause.
 *
 * READ-ONLY. No database writes.
 *
 * Usage:
 *   npx tsx scripts/postmortem-llm-enrichment.ts
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { chromium, Page, Response } from 'playwright'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const SAMPLE_SIZE = 50
const PER_PAGE_TIMEOUT_MS = 30_000
const MAX_PER_SCHOOL = 3 // enforce variety across schools

type Category =
  | 'no_tuition_on_page'
  | 'tuition_linked_offsite'
  | 'tuition_in_pdf'
  | 'tuition_behind_js'
  | 'page_404_or_domain_only'
  | 'cloudflare_or_waf'
  | 'tuition_present_but_llm_missed'
  | 'continuing_ed_or_custom'

interface ProbeResult {
  program_id: string
  program_name: string
  school_name: string
  url: string
  category: Category
  evidence?: string
}

const TUITION_RX = /\$\s?\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\$\s?\d{4,6}(?:\.\d{2})?/
const TUITION_KEYWORD_RX = /\b(tuition|fees?|cost|per credit|per semester)\b/i
const CONTED_RX = /(continuing\s+ed|continuing\s+studies|corporate training|custom training|contract training|professional development)/i

function classifyOffsiteLink(href: string): 'pdf' | 'offsite' | null {
  const h = href.toLowerCase()
  if (h.endsWith('.pdf') || h.includes('.pdf?')) return 'pdf'
  if (/(tuition|fees?|cost-of|cost_of|financial|fee-schedule)/i.test(h)) return 'offsite'
  return null
}

async function probe(page: Page, url: string, programName: string): Promise<{ category: Category; evidence?: string }> {
  // Bare-domain check
  try {
    const u = new URL(url)
    if (!u.pathname || u.pathname === '/' || u.pathname.length < 4) {
      return { category: 'page_404_or_domain_only', evidence: 'bare domain' }
    }
  } catch {
    return { category: 'page_404_or_domain_only', evidence: 'invalid URL' }
  }

  let response: Response | null = null
  try {
    response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: PER_PAGE_TIMEOUT_MS })
  } catch (err: any) {
    return { category: 'page_404_or_domain_only', evidence: `nav error: ${err?.message?.slice(0, 80)}` }
  }

  if (!response) {
    return { category: 'page_404_or_domain_only', evidence: 'no response' }
  }

  const status = response.status()
  if (status === 403 || status === 503 || status === 429) {
    return { category: 'cloudflare_or_waf', evidence: `HTTP ${status}` }
  }
  if (status >= 400) {
    return { category: 'page_404_or_domain_only', evidence: `HTTP ${status}` }
  }

  // Capture initial DOM-loaded text (pre-JS hydration)
  const initialText = await page.evaluate(() => document.body?.innerText || '').catch(() => '')

  // Wait for network idle to allow JS hydration
  let networkIdleOk = true
  try {
    await page.waitForLoadState('networkidle', { timeout: 8000 })
  } catch {
    networkIdleOk = false
  }

  const finalText = await page.evaluate(() => document.body?.innerText || '').catch(() => '')

  // Check for WAF/challenge content
  if (/cloudflare|attention required|just a moment|access denied/i.test(finalText.slice(0, 500))) {
    return { category: 'cloudflare_or_waf', evidence: 'challenge page' }
  }

  // Continuing ed / custom training
  if (CONTED_RX.test(programName) || CONTED_RX.test(finalText.slice(0, 2000))) {
    // Only label as conted if no tuition is present anywhere
    if (!TUITION_RX.test(finalText)) {
      return { category: 'continuing_ed_or_custom', evidence: 'conted/custom' }
    }
  }

  const hasDollar = TUITION_RX.test(finalText)
  const hasKeyword = TUITION_KEYWORD_RX.test(finalText)

  if (hasDollar && hasKeyword) {
    // Money + tuition keyword IS on page → LLM missed it
    const m = finalText.match(TUITION_RX)
    return { category: 'tuition_present_but_llm_missed', evidence: m?.[0] }
  }

  // Check links on page for offsite tuition / PDF fee schedule
  const links = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('a[href]')).map(a => ({
      href: (a as HTMLAnchorElement).href,
      text: (a as HTMLAnchorElement).innerText || '',
    }))
  }).catch(() => [] as { href: string; text: string }[])

  let pdfLink: string | undefined
  let offsiteLink: string | undefined
  for (const l of links) {
    if (!l.href) continue
    const linkType = classifyOffsiteLink(l.href)
    const linkTextHasTuition = /tuition|fees?|cost/i.test(l.text)
    if (linkType === 'pdf' && (linkTextHasTuition || /tuition|fees?/i.test(l.href))) {
      pdfLink = l.href
      break
    }
    if (linkType === 'offsite' || (linkTextHasTuition && l.href.startsWith('http'))) {
      if (!offsiteLink) offsiteLink = l.href
    }
  }
  if (pdfLink) return { category: 'tuition_in_pdf', evidence: pdfLink }
  if (offsiteLink) return { category: 'tuition_linked_offsite', evidence: offsiteLink }

  // JS-rendered? Initial text very short relative to final, AND networkidle helped
  if (initialText.length < 500 && finalText.length > 1500) {
    if (TUITION_RX.test(finalText) || TUITION_KEYWORD_RX.test(finalText)) {
      return { category: 'tuition_behind_js', evidence: `initial=${initialText.length}, final=${finalText.length}` }
    }
  }
  if (!networkIdleOk && finalText.length < 1000) {
    return { category: 'tuition_behind_js', evidence: 'networkidle timeout, thin DOM' }
  }

  // Default: page just doesn't mention tuition
  return { category: 'no_tuition_on_page' }
}

async function main() {
  console.log('Post-mortem: LLM enrichment pass')
  console.log('================================\n')

  // Replicate enrich-with-llm.ts targeting:
  //   admissions_url IS NOT NULL, length > 40, and no tuition row.
  // We pull a generously-sized candidate pool then enforce per-school cap for variety.
  const { data: candidates, error } = await supabase
    .from('programs')
    .select(`
      id, name, admissions_url, school_id,
      schools!inner(name),
      tuition!left(program_id, total_tuition)
    `)
    .not('admissions_url', 'is', null)
    .limit(2000)

  if (error) {
    console.error('Supabase error:', error)
    process.exit(1)
  }
  if (!candidates) {
    console.error('No candidates returned')
    process.exit(1)
  }

  // Filter: URL >40 chars, no tuition row
  const eligible = candidates.filter((p: any) => {
    const url: string = p.admissions_url || ''
    if (url.length <= 40) return false
    const hasTuition = p.tuition && (Array.isArray(p.tuition) ? p.tuition.length > 0 : !!p.tuition?.total_tuition)
    return !hasTuition
  })

  console.log(`Eligible pool: ${eligible.length} programs missing tuition with usable URLs`)

  // Shuffle for randomness
  for (let i = eligible.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[eligible[i], eligible[j]] = [eligible[j], eligible[i]]
  }

  // Enforce per-school cap for variety
  const perSchool = new Map<string, number>()
  const sample: any[] = []
  for (const p of eligible) {
    const sid = p.school_id
    const n = perSchool.get(sid) || 0
    if (n >= MAX_PER_SCHOOL) continue
    perSchool.set(sid, n + 1)
    sample.push(p)
    if (sample.length >= SAMPLE_SIZE) break
  }

  console.log(`Sampled ${sample.length} programs across ${perSchool.size} schools\n`)

  const browser = await chromium.launch({ headless: true })
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    locale: 'en-CA',
    viewport: { width: 1280, height: 800 },
  })
  const page = await context.newPage()
  page.setDefaultTimeout(PER_PAGE_TIMEOUT_MS)

  const results: ProbeResult[] = []

  for (let i = 0; i < sample.length; i++) {
    const p = sample[i]
    const schoolName = Array.isArray(p.schools) ? p.schools[0]?.name : p.schools?.name
    const label = `[${i + 1}/${sample.length}] ${schoolName} — ${p.name}`
    process.stdout.write(label.slice(0, 90).padEnd(92))
    let outcome: { category: Category; evidence?: string }
    try {
      outcome = await probe(page, p.admissions_url, p.name)
    } catch (err: any) {
      outcome = { category: 'page_404_or_domain_only', evidence: `probe error: ${err?.message?.slice(0, 60)}` }
    }
    console.log(outcome.category + (outcome.evidence ? ` (${outcome.evidence.slice(0, 60)})` : ''))
    results.push({
      program_id: p.id,
      program_name: p.name,
      school_name: schoolName || '?',
      url: p.admissions_url,
      ...outcome,
    })
  }

  await browser.close()

  // Tally
  const counts = new Map<Category, ProbeResult[]>()
  for (const r of results) {
    if (!counts.has(r.category)) counts.set(r.category, [])
    counts.get(r.category)!.push(r)
  }

  const order: Category[] = [
    'no_tuition_on_page',
    'tuition_linked_offsite',
    'tuition_in_pdf',
    'tuition_behind_js',
    'page_404_or_domain_only',
    'cloudflare_or_waf',
    'tuition_present_but_llm_missed',
    'continuing_ed_or_custom',
  ]

  console.log('\n\n## Root-cause breakdown\n')
  console.log('| category | count | % | example_url |')
  console.log('|---|---:|---:|---|')
  const total = results.length
  for (const cat of order) {
    const rs = counts.get(cat) || []
    const pct = ((rs.length / total) * 100).toFixed(0)
    const example = rs[0]?.url || '—'
    console.log(`| ${cat} | ${rs.length} | ${pct}% | ${example} |`)
  }
  console.log(`\nTotal sampled: ${total}`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
