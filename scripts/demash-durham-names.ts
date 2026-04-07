#!/usr/bin/env tsx

/**
 * Durham College's cheerio scrape concatenated each program card into a
 * single string of the form:
 *
 *   "<Program Name>(<modifier>)<Program Name again><Category 1><Category 2>..."
 *
 * e.g. "Architectural Technology (Co-op option available)Architectural
 *        TechnologyEngineering & Technology, Architecture..."
 *
 * The pattern is: a clean program name, optional parenthetical, then the
 * SAME program name repeated immediately, then category breadcrumbs in
 * Title Case glued together with no separators. We can recover the real
 * name by detecting the duplicate-name boundary.
 *
 * Strategy:
 *   1. Try to find the longest prefix that appears twice back-to-back
 *      (allowing an optional "(...)" between the two copies).
 *   2. If found, the prefix IS the real name.
 *   3. Otherwise, fall back to splitting on the first capitalized run after
 *      a lowercase letter (CategoryStart) — heuristic only.
 *
 * Usage:
 *   npx tsx scripts/demash-durham-names.ts          # dry-run
 *   npx tsx scripts/demash-durham-names.ts --apply  # write
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

const applyMode = process.argv.includes('--apply')

function demash(name: string): string | null {
  const trimmed = name.trim()
  if (trimmed.length <= 80) return null

  // Pattern 1: "<X>(<paren>)<X>..." or "<X><X>..."
  // Walk possible split points; longest match wins.
  for (let i = Math.min(120, trimmed.length - 2); i >= 8; i--) {
    const head = trimmed.slice(0, i)
    const rest = trimmed.slice(i)
    // skip optional parenthetical
    let after = rest
    const parenMatch = after.match(/^\s*\([^)]{1,80}\)\s*/)
    if (parenMatch) after = after.slice(parenMatch[0].length)
    if (after.startsWith(head)) {
      // Found duplicate. The real name is head + optional paren.
      return parenMatch ? `${head} ${parenMatch[0].trim()}` : head
    }
  }
  return null
}

async function main() {
  console.log('🪓 Durham College program name de-mash')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  console.log('============================================================\n')

  const { data: school, error: sErr } = await supabase
    .from('schools').select('id').ilike('name', 'Durham College').single()
  if (sErr || !school) { console.error('Durham College not found:', sErr); return }

  const { data: programs, error } = await supabase
    .from('programs').select('id, name').eq('school_id', school.id)
  if (error) throw error

  console.log(`Total Durham programs: ${programs!.length}`)
  const long = programs!.filter(p => p.name.length > 80)
  console.log(`Long names (>80 chars): ${long.length}\n`)

  const fixes: Array<{ id: string; before: string; after: string }> = []
  const skipped: Array<{ name: string }> = []

  for (const p of long) {
    const cleaned = demash(p.name)
    if (cleaned && cleaned.length >= 4 && cleaned.length < p.name.length) {
      fixes.push({ id: p.id, before: p.name, after: cleaned })
    } else {
      skipped.push({ name: p.name })
    }
  }

  console.log(`Recovered: ${fixes.length}`)
  console.log(`Skipped (no duplicate boundary): ${skipped.length}\n`)

  console.log('Sample fixes:')
  fixes.slice(0, 15).forEach(f => {
    console.log(`  BEFORE: ${f.before.substring(0, 100)}${f.before.length > 100 ? '...' : ''}`)
    console.log(`  AFTER:  ${f.after}\n`)
  })

  if (skipped.length) {
    console.log('Sample skipped (need manual review):')
    skipped.slice(0, 5).forEach(s => console.log(`  ${s.name.substring(0, 110)}`))
  }

  if (applyMode && fixes.length) {
    console.log(`\nApplying ${fixes.length} updates...`)
    let done = 0, errs = 0
    for (const f of fixes) {
      const { error } = await supabase.from('programs').update({ name: f.after }).eq('id', f.id)
      if (error) { errs++; console.log(`  ERR ${f.id}: ${error.message}`) }
      else done++
    }
    console.log(`✅ Updated ${done} (${errs} errors)`)
  } else if (!applyMode) {
    console.log('\n💡 Dry-run. Re-run with --apply to commit.')
  }
}

main().catch(e => { console.error(e); process.exit(1) })
