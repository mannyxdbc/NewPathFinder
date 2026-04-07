#!/usr/bin/env tsx

/**
 * Backfill short / bare-domain admissions_url values.
 *
 * Candidate programs:
 *   - admissions_url IS NULL
 *   - LENGTH(admissions_url) < 40
 *   - admissions_url matches bare domain (https?://host/?)
 *
 * Strategies:
 *   - ON colleges  -> query Ontario Colleges Algolia and use ProgramCollegeUrl
 *   - Universities -> fetch public sitemap.xml and match by program-name tokens
 *   - Others       -> skip (logged)
 *
 * Usage:
 *   npx tsx scripts/backfill-program-urls.ts
 *   npx tsx scripts/backfill-program-urls.ts --apply
 *   npx tsx scripts/backfill-program-urls.ts --school "Waterloo"
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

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
const schoolFilter = getArg('--school')

// ---------------------------------------------------------------------------
// Algolia (Ontario Colleges) — same config as scrape-aggregators.ts
// ---------------------------------------------------------------------------
const ALGOLIA_APP_ID = '6C7TQDV5UT'
const ALGOLIA_API_KEY = '100061233bd021c01dd3a146225e2155'
const ALGOLIA_INDEX = 'prod_ontcol_program_intakes'

// Map our DB school name -> Algolia CollegeName
const DB_TO_ALGOLIA: Record<string, string> = {
  'Algonquin College': 'Algonquin',
  'Collège Boréal': 'Boréal',
  'Cambrian College': 'Cambrian',
  'Canadore College': 'Canadore',
  'Centennial College': 'Centennial',
  'Conestoga College': 'Conestoga',
  'Confederation College': 'Confederation',
  'Durham College': 'Durham',
  'Fanshawe College': 'Fanshawe',
  'Fleming College': 'Fleming',
  'George Brown College': 'George Brown',
  'Georgian College': 'Georgian',
  'Humber Polytechnic': 'Humber',
  'La Cité': 'La Cité',
  'Lambton College': 'Lambton',
  'Loyalist College': 'Loyalist',
  'The Michener Institute': 'Michener',
  'Mohawk College': 'Mohawk',
  'Niagara College': 'Niagara',
  'Northern College': 'Northern',
  'Sault College': 'Sault',
  'Seneca Polytechnic': 'Seneca',
  'Sheridan College': 'Sheridan',
  'St. Clair College': 'St. Clair',
  'St. Lawrence College': 'St. Lawrence',
}

// Universities with known sitemap URLs. We fetch these once per school.
const UNIVERSITY_SITEMAPS: Record<string, string[]> = {
  'University of Waterloo': [
    'https://uwaterloo.ca/sitemap.xml',
    'https://uwaterloo.ca/future-students/sitemap.xml',
  ],
  'Simon Fraser University': ['https://www.sfu.ca/sitemap.xml'],
  'University of British Columbia': ['https://you.ubc.ca/sitemap.xml'],
  'University of Toronto': ['https://www.utoronto.ca/sitemap.xml'],
  'University of Calgary': ['https://www.ucalgary.ca/sitemap.xml'],
  'University of Windsor': ['https://www.uwindsor.ca/sitemap.xml'],
  'Toronto Metropolitan University': ['https://www.torontomu.ca/sitemap.xml'],
  'Dalhousie University': ['https://www.dal.ca/sitemap.xml'],
  'University of Saskatchewan': ['https://programs.usask.ca/sitemap.xml'],
  'McMaster University': ['https://www.mcmaster.ca/sitemap.xml'],
  'Western University': ['https://www.uwo.ca/sitemap.xml'],
  'Queen\'s University': ['https://www.queensu.ca/sitemap.xml'],
  'University of Ottawa': ['https://www.uottawa.ca/sitemap.xml'],
  'University of Alberta': ['https://www.ualberta.ca/sitemap.xml'],
  'York University': ['https://www.yorku.ca/sitemap.xml'],
  'McGill University': ['https://www.mcgill.ca/sitemap.xml'],
  'Concordia University': ['https://www.concordia.ca/sitemap.xml'],
  'University of Victoria': ['https://www.uvic.ca/sitemap.xml'],
  'Carleton University': ['https://carleton.ca/sitemap.xml'],
  'Université de Montréal': ['https://admission.umontreal.ca/sitemap.xml'],
  'University of Manitoba': ['https://umanitoba.ca/sitemap.xml'],
  'Université Laval': ['https://www.ulaval.ca/sitemap.xml'],
  'Brock University': ['https://brocku.ca/sitemap.xml'],
  'Athabasca University': ['https://www.athabascau.ca/sitemap.xml'],
  'Brandon University': ['https://www.brandonu.ca/sitemap.xml'],
  'Thompson Rivers University': ['https://www.tru.ca/sitemap.xml'],
  'Wilfrid Laurier University': ['https://www.wlu.ca/sitemap.xml'],
  'University of Guelph': ['https://www.uoguelph.ca/sitemap.xml'],
  'Lakehead University': ['https://www.lakeheadu.ca/sitemap.xml'],
  'Laurentian University': ['https://laurentian.ca/sitemap.xml'],
  'Saint Mary\'s University': ['https://www.smu.ca/sitemap.xml'],
  'University of Lethbridge': ['https://www.ulethbridge.ca/sitemap.xml'],
  'Trent University': ['https://www.trentu.ca/sitemap.xml'],
  'Cape Breton University': ['https://www.cbu.ca/sitemap.xml'],
  'University of Winnipeg': ['https://www.uwinnipeg.ca/sitemap.xml'],
  'Ontario Tech University': ['https://ontariotechu.ca/sitemap.xml'],
  'Université de Sherbrooke': ['https://www.usherbrooke.ca/sitemap.xml'],
  'University of Northern British Columbia': ['https://www.unbc.ca/sitemap.xml'],
  'Nipissing University': ['https://www.nipissingu.ca/sitemap.xml'],
  'Acadia University': ['https://www.acadiau.ca/sitemap.xml'],
  'British Columbia Institute of Technology': ['https://www.bcit.ca/sitemap.xml'],
}

// ---------------------------------------------------------------------------
// Candidate detection
// ---------------------------------------------------------------------------
const BARE_DOMAIN_RE = /^https?:\/\/[^\/]+\/?$/i

function isBadUrl(url: string | null): boolean {
  if (!url) return true
  if (url.length < 40) return true
  if (BARE_DOMAIN_RE.test(url.trim())) return true
  return false
}

// ---------------------------------------------------------------------------
// Token set ratio (fuzzy match, 0–100) — lightweight fuzzywuzzy clone
// ---------------------------------------------------------------------------
function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

const STOP = new Set([
  'the', 'of', 'and', 'in', 'a', 'to', 'for', 'with', 'at', 'on',
  'program', 'programs', 'diploma', 'certificate', 'degree', 'course',
])

function tokenSet(s: string): Set<string> {
  return new Set(tokenize(s).filter(t => !STOP.has(t) && t.length > 1))
}

function tokenSetRatio(a: string, b: string): number {
  const ta = tokenSet(a)
  const tb = tokenSet(b)
  if (ta.size === 0 || tb.size === 0) return 0
  let inter = 0
  for (const t of ta) if (tb.has(t)) inter++
  const union = new Set([...ta, ...tb]).size
  // Jaccard-like but weighted toward the smaller set, similar to token_set_ratio feel
  const jaccard = inter / union
  const coverage = inter / Math.min(ta.size, tb.size)
  return Math.round(((jaccard + coverage) / 2) * 100)
}

// ---------------------------------------------------------------------------
// Algolia lookup
// ---------------------------------------------------------------------------
interface AlgoliaHit {
  ProgramTitle: string
  CollegeName: string
  ProgramCollegeUrl: string
}

async function queryAlgoliaForCollege(algoliaName: string): Promise<AlgoliaHit[]> {
  const params = new URLSearchParams({
    query: '',
    hitsPerPage: '1000',
    page: '0',
    filters: `NOT IsTestCollege:true AND CollegeName:"${algoliaName}"`,
    attributesToRetrieve: 'ProgramTitle,CollegeName,ProgramCollegeUrl',
  }).toString()

  const resp = await fetch(
    `https://${ALGOLIA_APP_ID}-dsn.algolia.net/1/indexes/*/queries`,
    {
      method: 'POST',
      headers: {
        'x-algolia-api-key': ALGOLIA_API_KEY,
        'x-algolia-application-id': ALGOLIA_APP_ID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests: [{ indexName: ALGOLIA_INDEX, params }] }),
    },
  )
  if (!resp.ok) return []
  const json = await resp.json()
  return json.results?.[0]?.hits ?? []
}

// ---------------------------------------------------------------------------
// Sitemap fetch + parse. Supports sitemap index (recursive, one level).
// ---------------------------------------------------------------------------
async function fetchText(url: string, timeoutMs = 20000): Promise<string | null> {
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), timeoutMs)
    const resp = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'ScholarPath-Backfill/1.0' },
    })
    clearTimeout(t)
    if (!resp.ok) return null
    return await resp.text()
  } catch {
    return null
  }
}

function extractUrlsFromSitemap(xml: string): { urls: string[]; nestedSitemaps: string[] } {
  const urls: string[] = []
  const nestedSitemaps: string[] = []
  const locRe = /<loc>([^<]+)<\/loc>/gi
  let m: RegExpExecArray | null
  const isIndex = /<sitemapindex\b/i.test(xml)
  while ((m = locRe.exec(xml)) !== null) {
    const loc = m[1].trim()
    if (isIndex) nestedSitemaps.push(loc)
    else urls.push(loc)
  }
  return { urls, nestedSitemaps }
}

async function loadSitemapUrls(sitemapUrls: string[], maxUrls = 50000): Promise<string[]> {
  const all: string[] = []
  const seenSitemaps = new Set<string>()
  const queue = [...sitemapUrls]

  while (queue.length && all.length < maxUrls) {
    const sm = queue.shift()!
    if (seenSitemaps.has(sm)) continue
    seenSitemaps.add(sm)
    const xml = await fetchText(sm)
    if (!xml) continue
    const { urls, nestedSitemaps } = extractUrlsFromSitemap(xml)
    for (const u of urls) all.push(u)
    // Only chase a handful of nested sitemaps, prefer ones that look program-ish
    const ranked = nestedSitemaps
      .filter(u => !seenSitemaps.has(u))
      .sort((a, b) => {
        const score = (u: string) =>
          /program|future|undergrad|academic|admiss|calendar|study|degree/i.test(u) ? 0 : 1
        return score(a) - score(b)
      })
      .slice(0, 15)
    queue.push(...ranked)
  }
  return all
}

// Reject sitemap URLs that match these path fragments — they look program-ish on
// keyword scoring but are actually events, blog tags, asset uploads, etc.
// This is the hard filter. Quality is enforced by the token match threshold.
const URL_BLOCKLIST = /\/(events|event|tous-evenements|tag|tags|blog|news|sites\/g\/files|uploads|sites\/default\/files|wp-content|asset|assets|gallery|media|press|stories|stories-of|video|videos|podcast|cdn-cgi)\/|\.(jpe?g|png|gif|svg|webp|mp4|mov|webm|ico|css|js)(\?|$)/i

function isPlausibleProgramUrl(url: string): boolean {
  const path = url.replace(/^https?:\/\/[^\/]+/, '')
  if (URL_BLOCKLIST.test(path)) return false
  return true
}

function bestSitemapMatch(urls: string[], programName: string, minScore = 70): { url: string; score: number } | null {
  const progTokens = Array.from(tokenSet(programName))
  if (progTokens.length === 0) return null

  let best: { url: string; score: number } | null = null
  for (const url of urls) {
    // Hard filter: URL must look like a program page, not an event/asset/blog
    if (!isPlausibleProgramUrl(url)) continue

    // derive text from path/slug
    const path = url.replace(/^https?:\/\/[^\/]+/, '').toLowerCase()
    // Quick prefilter: must contain at least one token
    let hit = false
    for (const t of progTokens) {
      if (path.includes(t)) { hit = true; break }
    }
    if (!hit) continue
    const pathText = path.replace(/[\-_\/]/g, ' ').replace(/\.html?$/, '')
    const score = tokenSetRatio(programName, pathText)
    if (!best || score > best.score) {
      best = { url, score }
    }
  }
  if (!best || best.score < minScore) return null
  return best
}

// ---------------------------------------------------------------------------
// Coverage helper
// ---------------------------------------------------------------------------
async function manualCountGoodUrls(total: number): Promise<{ total: number; good: number }> {
  let good = 0
  let from = 0
  const batch = 1000
  while (true) {
    const { data } = await supabase
      .from('programs')
      .select('admissions_url')
      .range(from, from + batch - 1)
    if (!data || data.length === 0) break
    for (const r of data) {
      const u = r.admissions_url || ''
      if (u.length >= 40 && !BARE_DOMAIN_RE.test(u.trim())) good++
    }
    if (data.length < batch) break
    from += batch
  }
  return { total, good }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function loadCandidates() {
  // Fetch programs + school info in pages
  const rows: Array<{ id: string; name: string; admissions_url: string | null; school_id: string; school_name: string; province: string | null }> = []
  let from = 0
  const batch = 1000
  while (true) {
    const { data, error } = await supabase
      .from('programs')
      .select('id, name, admissions_url, school_id, schools!inner(name, state_province)')
      .range(from, from + batch - 1)
    if (error) { console.error(error); break }
    if (!data || data.length === 0) break
    for (const r of data as any[]) {
      rows.push({
        id: r.id,
        name: r.name,
        admissions_url: r.admissions_url,
        school_id: r.school_id,
        school_name: r.schools?.name || 'Unknown',
        province: r.schools?.state_province || null,
      })
    }
    if (data.length < batch) break
    from += batch
  }
  return rows.filter(r => {
    if (schoolFilter && !r.school_name.toLowerCase().includes(schoolFilter.toLowerCase())) return false
    return isBadUrl(r.admissions_url)
  })
}

async function main() {
  console.log('🔗 ScholarPath — Backfill short/bare admissions_url values')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  if (schoolFilter) console.log(`  School: ${schoolFilter}`)
  console.log('============================================================\n')

  console.log('Measuring baseline coverage...')
  const before = await manualCountGoodUrls(0)
  // We only want the baseline good count; total comes from a cheap count.
  const { count: totalAll } = await supabase.from('programs').select('*', { count: 'exact', head: true })
  before.total = totalAll || 0
  console.log(`  Baseline: ${before.good}/${before.total} programs with usable URL (>=40 chars, not bare domain) = ${(100 * before.good / before.total).toFixed(1)}%\n`)

  console.log('Loading candidates...')
  const candidates = await loadCandidates()
  console.log(`  Candidates: ${candidates.length}\n`)

  // Group by school
  const bySchool = new Map<string, typeof candidates>()
  for (const c of candidates) {
    if (!bySchool.has(c.school_name)) bySchool.set(c.school_name, [] as any)
    bySchool.get(c.school_name)!.push(c)
  }

  // Summary counters
  const summary = {
    found: 0,
    skippedBelowThreshold: 0,
    skippedNoSource: 0,
    errors: 0,
    byStrategy: { algolia: 0, sitemap: 0 } as Record<string, number>,
  }

  // Cache per school
  const algoliaCache = new Map<string, AlgoliaHit[]>()
  const sitemapCache = new Map<string, string[]>()

  // Per-school report
  const perSchoolReport: Array<{ school: string; total: number; found: number; skippedLow: number; noSource: number; strategy: string }> = []

  for (const [schoolName, progs] of bySchool.entries()) {
    const isONCollege = schoolName in DB_TO_ALGOLIA
    const sitemapList = UNIVERSITY_SITEMAPS[schoolName]
    let strategy: 'algolia' | 'sitemap' | 'skip' = 'skip'
    if (isONCollege) strategy = 'algolia'
    else if (sitemapList) strategy = 'sitemap'

    let hits: AlgoliaHit[] = []
    let sitemapUrls: string[] = []

    if (strategy === 'algolia') {
      const algoliaName = DB_TO_ALGOLIA[schoolName]
      if (!algoliaCache.has(algoliaName)) {
        process.stdout.write(`  [algolia] fetching ${algoliaName}...`)
        const h = await queryAlgoliaForCollege(algoliaName)
        algoliaCache.set(algoliaName, h)
        console.log(` ${h.length} programs`)
      }
      hits = algoliaCache.get(algoliaName)!
    } else if (strategy === 'sitemap') {
      if (!sitemapCache.has(schoolName)) {
        process.stdout.write(`  [sitemap] loading for ${schoolName}...`)
        const urls = await loadSitemapUrls(sitemapList)
        sitemapCache.set(schoolName, urls)
        console.log(` ${urls.length} URLs`)
      }
      sitemapUrls = sitemapCache.get(schoolName)!
    }

    let sFound = 0, sLow = 0, sNone = 0

    for (const prog of progs) {
      if (strategy === 'skip') { sNone++; continue }

      let newUrl: string | null = null
      let score = 0

      if (strategy === 'algolia') {
        let best: { url: string; score: number } | null = null
        for (const h of hits) {
          if (!h.ProgramCollegeUrl) continue
          const s = tokenSetRatio(prog.name, h.ProgramTitle)
          if (!best || s > best.score) best = { url: h.ProgramCollegeUrl, score: s }
        }
        if (best && best.score >= 92 && best.url.length >= 40) {
          newUrl = best.url
          score = best.score
        } else if (best) {
          score = best.score
        }
      } else if (strategy === 'sitemap') {
        const match = bestSitemapMatch(sitemapUrls, prog.name, 70)
        if (match) { newUrl = match.url; score = match.score }
      }

      if (newUrl) {
        sFound++
        summary.found++
        summary.byStrategy[strategy]++
        if (applyMode) {
          const { error } = await supabase
            .from('programs')
            .update({ admissions_url: newUrl })
            .eq('id', prog.id)
          if (error) { summary.errors++; console.log(`    ERR ${prog.name}: ${error.message}`) }
        }
        if (sFound <= 2) console.log(`    ✓ ${prog.name} -> ${newUrl} (score ${score})`)
      } else {
        sLow++
        summary.skippedBelowThreshold++
      }
    }

    perSchoolReport.push({
      school: schoolName,
      total: progs.length,
      found: sFound,
      skippedLow: sLow,
      noSource: sNone,
      strategy,
    })

    if (strategy === 'skip') {
      summary.skippedNoSource += progs.length
    }

    console.log(`  ${schoolName}: found=${sFound} lowScore=${sLow} noSource=${sNone} (${strategy})`)
  }

  console.log('\n============================================================')
  console.log('📊 Per-school summary:')
  perSchoolReport
    .sort((a, b) => b.total - a.total)
    .forEach(r => console.log(`  ${r.school.padEnd(40)} total=${r.total}  found=${r.found}  low=${r.skippedLow}  noSrc=${r.noSource}  [${r.strategy}]`))

  console.log('\n📊 Totals:')
  console.log(`  Found:                ${summary.found}`)
  console.log(`    via Algolia:        ${summary.byStrategy.algolia}`)
  console.log(`    via Sitemap:        ${summary.byStrategy.sitemap}`)
  console.log(`  Below threshold:      ${summary.skippedBelowThreshold}`)
  console.log(`  No source available:  ${summary.skippedNoSource}`)
  console.log(`  Errors:               ${summary.errors}`)

  if (applyMode) {
    console.log('\nMeasuring post-run coverage...')
    const after = await manualCountGoodUrls(before.total)
    console.log(`  Before: ${before.good}/${before.total} (${(100 * before.good / before.total).toFixed(1)}%)`)
    console.log(`  After:  ${after.good}/${after.total} (${(100 * after.good / after.total).toFixed(1)}%)`)
    console.log(`  Delta:  +${after.good - before.good}`)
  } else {
    console.log('\n💡 Dry-run. Re-run with --apply to write.')
  }
}

main().catch(e => { console.error(e); process.exit(1) })
