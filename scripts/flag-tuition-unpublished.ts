#!/usr/bin/env tsx

/**
 * Flag programs whose tuition is genuinely unpublished (apprenticeships,
 * continuing-ed, part-time custom training, micro-credentials).
 *
 * Prerequisite:
 *   Apply supabase-migration-tuition-unpublished.sql first.
 *
 * Detection (conservative — false positives are worse than false negatives):
 *   - program name or description matches /apprentice|continuing education|
 *     part.?time|custom training|professional development|micro.?credential|
 *     workshop|corporate training/i
 *   - AND (duration_months is null OR duration_months < 3) — i.e. the
 *     program is NOT a standard full-time credential.
 *
 * Usage:
 *   npx tsx scripts/flag-tuition-unpublished.ts           # dry-run
 *   npx tsx scripts/flag-tuition-unpublished.ts --apply   # write
 *   npx tsx scripts/flag-tuition-unpublished.ts --stats   # just print adjusted coverage
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const args = process.argv.slice(2)
const applyMode = args.includes('--apply')
const statsOnly = args.includes('--stats')

const UNPUBLISHED_RE =
  /apprentice|continuing education|part.?time|custom training|professional development|micro.?credential|workshop|corporate training/i

// ---------------------------------------------------------------------------
// Coverage helper (raw + adjusted)
// ---------------------------------------------------------------------------
export async function coverageStats(): Promise<{
  totalPrograms: number
  tuitionCount: number
  reqsCount: number
  unpublishedCount: number
  rawTuition: number
  rawReqs: number
  adjustedTuition: number
  adjustedReqs: number
}> {
  const { count: totalPrograms } = await supabase
    .from('programs')
    .select('*', { count: 'exact', head: true })

  let unpublishedCount = 0
  try {
    const { count } = await supabase
      .from('programs')
      .select('*', { count: 'exact', head: true })
      .eq('tuition_unpublished', true)
    unpublishedCount = count || 0
  } catch {
    unpublishedCount = 0
  }

  // Programs with tuition row (total_tuition not null)
  const { count: tuitionCount } = await supabase
    .from('tuition')
    .select('*', { count: 'exact', head: true })
    .not('total_tuition', 'is', null)

  // Programs with admission_requirements row with at least one signal
  const { count: reqsCount } = await supabase
    .from('admission_requirements')
    .select('*', { count: 'exact', head: true })

  const total = totalPrograms || 0
  const adjustedDen = Math.max(1, total - unpublishedCount)
  const rawTuition = total ? (100 * (tuitionCount || 0)) / total : 0
  const rawReqs = total ? (100 * (reqsCount || 0)) / total : 0

  // Adjusted: subtract from BOTH numerator and denominator any tuition/reqs
  // rows whose program is flagged unpublished. Without this fix, the metric
  // overstates coverage (Mana review).
  let adjustedTuitionCount = tuitionCount || 0
  let adjustedReqsCount = reqsCount || 0
  if (unpublishedCount > 0) {
    try {
      const { data: unpub } = await supabase
        .from('programs')
        .select('id')
        .eq('tuition_unpublished', true)
      const unpubIds = new Set((unpub || []).map((r: any) => r.id))
      if (unpubIds.size > 0) {
        // Pull all tuition program_ids and filter out the unpublished ones
        const tIds: string[] = []
        let from = 0
        while (true) {
          const { data } = await supabase.from('tuition').select('program_id').range(from, from + 999)
          if (!data || data.length === 0) break
          for (const r of data as any[]) tIds.push(r.program_id)
          if (data.length < 1000) break
          from += 1000
        }
        adjustedTuitionCount = tIds.filter(id => !unpubIds.has(id)).length

        const rIds: string[] = []
        from = 0
        while (true) {
          const { data } = await supabase.from('admission_requirements').select('program_id').range(from, from + 999)
          if (!data || data.length === 0) break
          for (const r of data as any[]) rIds.push(r.program_id)
          if (data.length < 1000) break
          from += 1000
        }
        adjustedReqsCount = rIds.filter(id => !unpubIds.has(id)).length
      }
    } catch {
      // Column missing or query failed — fall back to raw counts.
    }
  }
  const adjustedTuition = (100 * adjustedTuitionCount) / adjustedDen
  const adjustedReqs = (100 * adjustedReqsCount) / adjustedDen

  return {
    totalPrograms: total,
    tuitionCount: tuitionCount || 0,
    reqsCount: reqsCount || 0,
    unpublishedCount,
    rawTuition,
    rawReqs,
    adjustedTuition,
    adjustedReqs,
  }
}

function printStats(label: string, s: Awaited<ReturnType<typeof coverageStats>>) {
  console.log(`\n📊 ${label}`)
  console.log(`  Total programs:          ${s.totalPrograms}`)
  console.log(`  Flagged unpublished:     ${s.unpublishedCount}`)
  console.log(`  Adjusted denominator:    ${s.totalPrograms - s.unpublishedCount}`)
  console.log(`  Tuition rows:            ${s.tuitionCount}`)
  console.log(`  Reqs rows:               ${s.reqsCount}`)
  console.log(`  RAW      tuition:        ${s.rawTuition.toFixed(1)}%`)
  console.log(`  ADJUSTED tuition:        ${s.adjustedTuition.toFixed(1)}%`)
  console.log(`  RAW      requirements:   ${s.rawReqs.toFixed(1)}%`)
  console.log(`  ADJUSTED requirements:   ${s.adjustedReqs.toFixed(1)}%`)
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('🏷️  ScholarPath — Flag tuition_unpublished programs')
  console.log(`  MODE: ${statsOnly ? 'STATS-ONLY' : applyMode ? 'APPLY' : 'DRY-RUN'}`)
  console.log('============================================================')

  const before = await coverageStats()
  printStats('BEFORE', before)

  if (statsOnly) return

  // Load all programs with needed fields + school name
  console.log('\nLoading programs...')
  const rows: Array<{
    id: string
    name: string
    description: string | null
    duration_months: number | null
    school_name: string
    current: boolean
  }> = []

  // Detect whether the column exists yet
  let hasColumn = true
  {
    const { error } = await supabase.from('programs').select('tuition_unpublished').limit(1)
    if (error && /tuition_unpublished/i.test(error.message)) hasColumn = false
  }
  if (!hasColumn) {
    console.log('\n⚠️  programs.tuition_unpublished column does not exist yet.')
    console.log('   Run supabase-migration-tuition-unpublished.sql first.')
    if (applyMode) process.exit(1)
  }

  let from = 0
  const batch = 1000
  const selectCols = hasColumn
    ? 'id, name, description, duration_months, tuition_unpublished, schools!inner(name)'
    : 'id, name, description, duration_months, schools!inner(name)'
  while (true) {
    const { data, error } = await supabase
      .from('programs')
      .select(selectCols)
      .range(from, from + batch - 1)
    if (error) { console.error(error); break }
    if (!data || data.length === 0) break
    for (const r of data as any[]) {
      rows.push({
        id: r.id,
        name: r.name,
        description: r.description,
        duration_months: r.duration_months,
        school_name: r.schools?.name || 'Unknown',
        current: !!r.tuition_unpublished,
      })
    }
    if (data.length < batch) break
    from += batch
  }
  console.log(`  Loaded: ${rows.length}`)

  // Detect
  const toFlag: typeof rows = []
  const bySchool = new Map<string, number>()
  for (const r of rows) {
    if (r.current) continue // already flagged
    const haystack = `${r.name} ${r.description || ''}`
    if (!UNPUBLISHED_RE.test(haystack)) continue
    // AND not a standard full-time credential
    if (r.duration_months != null && r.duration_months >= 3) continue
    toFlag.push(r)
    bySchool.set(r.school_name, (bySchool.get(r.school_name) || 0) + 1)
  }

  console.log(`\n  Programs to flag: ${toFlag.length}`)
  console.log('  By school (top 20):')
  Array.from(bySchool.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .forEach(([s, n]) => console.log(`    ${s.padEnd(40)} ${n}`))

  if (toFlag.length > 0 && toFlag.length <= 10) {
    console.log('\n  Sample:')
    toFlag.slice(0, 10).forEach(r => console.log(`    - ${r.name} (${r.school_name}) d=${r.duration_months}`))
  } else if (toFlag.length > 10) {
    console.log('\n  Sample (first 10):')
    toFlag.slice(0, 10).forEach(r => console.log(`    - ${r.name} (${r.school_name}) d=${r.duration_months}`))
  }

  if (applyMode && toFlag.length > 0) {
    console.log('\nApplying...')
    let done = 0, errors = 0
    // Batch update 200 at a time via .in()
    for (let i = 0; i < toFlag.length; i += 200) {
      const chunk = toFlag.slice(i, i + 200).map(r => r.id)
      const { error } = await supabase
        .from('programs')
        .update({ tuition_unpublished: true })
        .in('id', chunk)
      if (error) { errors++; console.log(`  ERR: ${error.message}`) }
      else done += chunk.length
      process.stdout.write('.')
    }
    console.log(`\n  Updated: ${done}, errors: ${errors}`)

    const after = await coverageStats()
    printStats('AFTER', after)
    console.log('\n  Adjusted tuition delta:      ' +
      (after.adjustedTuition - before.adjustedTuition).toFixed(1) + '%')
  } else if (!applyMode) {
    console.log('\n💡 Dry-run. Re-run with --apply to write.')
  }
}

if (require.main === module) {
  main().catch(e => { console.error(e); process.exit(1) })
}
