#!/usr/bin/env tsx

/**
 * Backfill programs.description for Ontario college programs from the
 * ontariocolleges.ca Algolia index. We already use this index for URL
 * matching (see backfill-program-urls.ts) and have confirmed it exposes
 * a ProgramDescription field (~280 chars, truncated with an ellipsis).
 *
 * Approach:
 *   1. For each ON college in DB_TO_ALGOLIA, pull every hit with
 *      ProgramTitle + ProgramDescription
 *   2. Load DB programs for that school where description is null
 *   3. Fuzzy-match DB name → Algolia ProgramTitle (token_set_ratio >= 70)
 *   4. Write the matched ProgramDescription
 *
 * Usage:
 *   npx tsx scripts/backfill-descriptions-algolia.ts          # dry-run
 *   npx tsx scripts/backfill-descriptions-algolia.ts --apply  # write
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

const applyMode = process.argv.includes('--apply')

const ALGOLIA_APP_ID = '6C7TQDV5UT'
const ALGOLIA_API_KEY = '100061233bd021c01dd3a146225e2155'
const ALGOLIA_INDEX = 'prod_ontcol_program_intakes'

// Same mapping as backfill-program-urls.ts — keep in sync.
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

// ---------------------------------------------------------------------------
// Token set ratio (same as backfill-program-urls.ts)
// ---------------------------------------------------------------------------
const STOP = new Set(['the', 'of', 'and', 'in', 'a', 'to', 'for', 'with', 'at', 'on',
  'program', 'programs', 'diploma', 'certificate', 'degree', 'course'])
function tokenSet(s: string): Set<string> {
  return new Set(
    s.toLowerCase().replace(/[^\w\s]/g, ' ').split(/\s+/).filter(t => t && t.length > 1 && !STOP.has(t)),
  )
}
function tokenSetRatio(a: string, b: string): number {
  const ta = tokenSet(a), tb = tokenSet(b)
  if (!ta.size || !tb.size) return 0
  let inter = 0
  for (const t of ta) if (tb.has(t)) inter++
  const jaccard = inter / new Set([...ta, ...tb]).size
  const coverage = inter / Math.min(ta.size, tb.size)
  return Math.round(((jaccard + coverage) / 2) * 100)
}

// ---------------------------------------------------------------------------
// Algolia
// ---------------------------------------------------------------------------
interface Hit { ProgramTitle: string; ProgramDescription?: string; ProgramCollegeUrl?: string }

async function queryAlgolia(collegeName: string): Promise<Hit[]> {
  const resp = await fetch(
    `https://${ALGOLIA_APP_ID}-dsn.algolia.net/1/indexes/*/queries`,
    {
      method: 'POST',
      headers: {
        'x-algolia-api-key': ALGOLIA_API_KEY,
        'x-algolia-application-id': ALGOLIA_APP_ID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [{
          indexName: ALGOLIA_INDEX,
          params: new URLSearchParams({
            query: '',
            hitsPerPage: '1000',
            page: '0',
            filters: `NOT IsTestCollege:true AND CollegeName:"${collegeName}"`,
            attributesToRetrieve: 'ProgramTitle,ProgramDescription',
          }).toString(),
        }],
      }),
    },
  )
  if (!resp.ok) return []
  const json = await resp.json()
  return json.results?.[0]?.hits ?? []
}

async function fetchAll<T = any>(table: string, select: string, filter?: (q: any) => any): Promise<T[]> {
  const all: T[] = []
  let from = 0
  while (true) {
    let q: any = supabase.from(table).select(select).range(from, from + 999)
    if (filter) q = filter(q)
    const { data, error } = await q
    if (error) throw error
    if (!data || !data.length) break
    all.push(...data)
    if (data.length < 1000) break
    from += 1000
  }
  return all
}

async function main() {
  console.log('📝 Backfill program descriptions from Ontario Colleges Algolia')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  console.log('============================================================\n')

  const schools = await fetchAll<{ id: string; name: string }>('schools', 'id, name')
  const sByName = new Map(schools.map(s => [s.name, s]))

  const missingProgs = await fetchAll<{ id: string; name: string; school_id: string }>(
    'programs', 'id, name, school_id', q => q.is('description', null),
  )
  console.log(`Programs missing description: ${missingProgs.length}`)

  // Group by school
  const bySchool = new Map<string, Array<{ id: string; name: string }>>()
  for (const p of missingProgs) {
    const s = schools.find(x => x.id === p.school_id)
    if (!s || !DB_TO_ALGOLIA[s.name]) continue
    if (!bySchool.has(s.name)) bySchool.set(s.name, [])
    bySchool.get(s.name)!.push({ id: p.id, name: p.name })
  }

  console.log(`ON colleges with gaps: ${bySchool.size}\n`)

  const updates: Array<{ id: string; description: string }> = []
  let lowScore = 0, noHit = 0

  for (const [schoolName, progs] of bySchool) {
    const algoliaName = DB_TO_ALGOLIA[schoolName]
    const hits = await queryAlgolia(algoliaName)
    const hitsWithDesc = hits.filter(h => h.ProgramDescription && h.ProgramDescription.length > 20)
    console.log(`  ${schoolName.padEnd(32)} gaps=${String(progs.length).padStart(3)}  algolia=${String(hitsWithDesc.length).padStart(4)}`)

    for (const p of progs) {
      let best: { score: number; desc: string } | null = null
      for (const h of hitsWithDesc) {
        const s = tokenSetRatio(p.name, h.ProgramTitle)
        if (!best || s > best.score) best = { score: s, desc: h.ProgramDescription! }
      }
      if (!best) { noHit++; continue }
      if (best.score < 70) { lowScore++; continue }
      updates.push({ id: p.id, description: best.desc.replace(/…$/, '').trim() })
    }
  }

  console.log(`\nMatches: ${updates.length}`)
  console.log(`Low score: ${lowScore}`)
  console.log(`No hit:    ${noHit}`)

  console.log('\nSample:')
  updates.slice(0, 5).forEach(u => {
    const p = missingProgs.find(x => x.id === u.id)!
    console.log(`  ${p.name}`)
    console.log(`    → ${u.description.substring(0, 140)}...`)
  })

  if (applyMode && updates.length) {
    console.log(`\nApplying ${updates.length}...`)
    let ok = 0, errs = 0
    for (const u of updates) {
      const { error } = await supabase.from('programs').update({ description: u.description }).eq('id', u.id)
      if (error) errs++
      else ok++
    }
    console.log(`✅ ${ok} updated (${errs} errors)`)
  } else if (!applyMode) {
    console.log('\n💡 Dry-run. Re-run with --apply to write.')
  }
}

main().catch(e => { console.error(e); process.exit(1) })
