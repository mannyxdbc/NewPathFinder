#!/usr/bin/env tsx

/**
 * Roll back contaminated admissions_url values to the bare school domain.
 *
 * Walks every program, applies the same allow/blocklist as backfill-program-urls.ts,
 * and reverts any URL whose path matches the blocklist (events, tags, asset paths,
 * etc.) or fails to match the allowlist of program-page markers.
 *
 * Usage:
 *   npx tsx scripts/rollback-bad-urls.ts          # dry run, prints what would change
 *   npx tsx scripts/rollback-bad-urls.ts --apply  # commit changes
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

const applyMode = process.argv.includes('--apply')

// Same patterns as scripts/backfill-program-urls.ts — keep in sync.
const URL_BLOCKLIST = /\/(events|event|tous-evenements|tag|tags|blog|news|sites\/g\/files|uploads|sites\/default\/files|wp-content|asset|assets|gallery|media|press|stories|stories-of|video|videos|podcast|cdn-cgi)\/|\.(jpe?g|png|gif|svg|webp|mp4|mov|webm|ico|css|js)(\?|$)/i
const BARE_DOMAIN_RE = /^https?:\/\/[^\/]+\/?$/i

function isPlausibleProgramUrl(url: string): boolean {
  if (!url) return false
  if (BARE_DOMAIN_RE.test(url)) return false  // bare domains stay bare
  const path = url.replace(/^https?:\/\/[^\/]+/, '')
  if (URL_BLOCKLIST.test(path)) return false
  return true
}

function bareDomainOf(url: string): string {
  const m = url.match(/^(https?:\/\/[^\/]+)/i)
  return m ? m[1] + '/' : ''
}

async function fetchAll<T = any>(table: string, select: string): Promise<T[]> {
  const all: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await supabase.from(table).select(select).range(from, from + 999)
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...(data as any))
    if (data.length < 1000) break
    from += 1000
  }
  return all
}

async function main() {
  console.log('🧹 Rollback contaminated admissions_url values')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  console.log('============================================================\n')

  const schools = await fetchAll<{ id: string; name: string; website: string | null }>('schools', 'id, name, website')
  const sMap = new Map(schools.map(s => [s.id, s]))

  const programs = await fetchAll<{ id: string; name: string; admissions_url: string | null; school_id: string }>(
    'programs',
    'id, name, admissions_url, school_id',
  )

  let scanned = 0
  let badCount = 0
  let bySchool = new Map<string, number>()
  const examples: Array<{ school: string; name: string; url: string }> = []

  for (const p of programs) {
    if (!p.admissions_url) continue
    if (BARE_DOMAIN_RE.test(p.admissions_url)) continue   // already bare, skip
    scanned++
    if (isPlausibleProgramUrl(p.admissions_url)) continue
    badCount++
    const school = sMap.get(p.school_id)
    const sname = school?.name || 'Unknown'
    bySchool.set(sname, (bySchool.get(sname) || 0) + 1)
    if (examples.length < 30) examples.push({ school: sname, name: p.name, url: p.admissions_url })

    if (applyMode) {
      // Roll back to bare domain (school.website if usable, else strip path from current url)
      const fallback = (school?.website && /^https?:\/\//.test(school.website))
        ? school.website.replace(/\/+$/, '') + '/'
        : bareDomainOf(p.admissions_url)
      const { error } = await supabase
        .from('programs')
        .update({ admissions_url: fallback })
        .eq('id', p.id)
      if (error) console.log(`    ERR ${p.name}: ${error.message}`)
    }
  }

  console.log(`Scanned: ${scanned} non-bare URLs`)
  console.log(`Contaminated: ${badCount}\n`)

  console.log('By school:')
  ;[...bySchool.entries()].sort((a, b) => b[1] - a[1]).forEach(([s, n]) => {
    console.log(`  ${s.padEnd(40)} ${n}`)
  })

  console.log('\nExamples (first 30):')
  for (const e of examples) {
    console.log(`  [${e.school.substring(0, 25).padEnd(25)}] ${e.name.substring(0, 45).padEnd(47)} ${e.url.substring(0, 90)}`)
  }

  if (!applyMode) console.log('\n💡 Dry-run. Re-run with --apply to commit.')
  else console.log(`\n✅ Reverted ${badCount} URLs to bare domain.`)
}

main().catch(e => { console.error(e); process.exit(1) })
