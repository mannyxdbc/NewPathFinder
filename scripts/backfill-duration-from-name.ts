#!/usr/bin/env tsx

/**
 * Recover programs.duration_months from patterns baked into the program
 * name or description. No scraping — pure regex.
 *
 * Patterns handled:
 *   "2-year diploma"                           → 24
 *   "four-year honours bachelor"               → 48
 *   "16-month graduate certificate"            → 16
 *   "8 month certificate" / "eight-month"      → 8
 *   "(6 semesters)"                            → 24 (semester=4 months)
 *   "three years"                              → 36
 *   "one academic year"                        → 8
 *
 * Also applies defaults from credential type when no explicit duration
 * is found (conservative — only for credentials where the length is
 * essentially universal in Canada):
 *   Bachelor / honours bachelor → 48 (4 years)
 *   Master's (non-MBA)          → 24 (2 years)
 *   MBA / EMBA                  → 16 (varies 12–24, use 16 mean)
 *   PhD / doctorate             → 48 (4 years nominal)
 *   Graduate certificate        → 8  (1 academic year)
 *
 * Usage:
 *   npx tsx scripts/backfill-duration-from-name.ts          # dry-run
 *   npx tsx scripts/backfill-duration-from-name.ts --apply  # write
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

const applyMode = process.argv.includes('--apply')

const WORD_NUM: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, eleven: 11, twelve: 12,
}

function wordOrNum(s: string): number | null {
  const n = parseFloat(s)
  if (isFinite(n)) return n
  return WORD_NUM[s.toLowerCase()] ?? null
}

function extractMonths(text: string): number | null {
  const t = text.toLowerCase()

  // "<n>-month" or "<n> month" (digit or word)
  let m = t.match(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[-\s]months?\b/)
  if (m) { const n = wordOrNum(m[1]); if (n && n >= 1 && n <= 96) return Math.round(n) }

  // "<n>-year" / "<n> year" / "<n>-yr"
  m = t.match(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight)[-\s](?:year|yr)s?\b/)
  if (m) { const n = wordOrNum(m[1]); if (n && n >= 0.5 && n <= 8) return Math.round(n * 12) }

  // "<n> semester" / "<n>-semester" → 4 months each
  m = t.match(/\b(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight)[-\s]semesters?\b/)
  if (m) { const n = wordOrNum(m[1]); if (n && n >= 1 && n <= 12) return Math.round(n * 4) }

  // "one academic year" / "two academic years"
  m = t.match(/\b(one|two|three|four|\d+)\s+academic\s+years?\b/)
  if (m) { const n = wordOrNum(m[1]); if (n) return n * 8 }

  return null
}

function defaultFromCredential(degreeType: string | null, name: string): number | null {
  const hay = `${degreeType || ''} ${name}`.toLowerCase()
  if (/\b(phd|ph\.d|doctor of philosophy|doctorate|dphil)\b/.test(hay)) return 48
  if (/\b(emba|executive mba)\b/.test(hay)) return 20
  if (/\bmba\b/.test(hay)) return 16
  if (/\b(graduate certificate|post.?graduate certificate)\b/.test(hay)) return 8
  if (/\b(graduate diploma|post.?graduate diploma)\b/.test(hay)) return 12
  if (/\b(master|msc|m\.sc|ma\b|m\.a|meng|m\.eng|llm|med\b|m\.ed|mn\b|march|m\.arch)\b/.test(hay)) return 24
  if (/\bhonours bachelor|honors bachelor\b/.test(hay)) return 48
  if (/\b(bachelor|bsc|b\.sc|bba|bcom|beng|ba\b|bfa|bed)\b/.test(hay)) return 48
  if (/\badvanced diploma\b/.test(hay)) return 36
  if (/\bdiploma\b/.test(hay)) return 24
  if (/\bcertificate\b/.test(hay)) return 12
  return null
}

async function fetchAll<T = any>(table: string, select: string, filter?: (q: any) => any): Promise<T[]> {
  const all: T[] = []
  let from = 0
  while (true) {
    let q: any = supabase.from(table).select(select).range(from, from + 999)
    if (filter) q = filter(q)
    const { data, error } = await q
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...data)
    if (data.length < 1000) break
    from += 1000
  }
  return all
}

async function main() {
  console.log('⏱  Backfill duration_months from program name/description')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  console.log('============================================================\n')

  const rows = await fetchAll<{
    id: string; name: string; degree_type: string | null;
    description: string | null; duration_months: number | null
  }>('programs', 'id, name, degree_type, description, duration_months',
    q => q.is('duration_months', null))

  console.log(`Programs missing duration: ${rows.length}\n`)

  const fixes: Array<{ id: string; value: number; source: 'explicit' | 'credential' }> = []
  const extractedFromName: string[] = []
  const fromDesc: string[] = []
  const fromDefault: string[] = []
  let noMatch = 0

  for (const p of rows) {
    const nameMonths = extractMonths(p.name)
    if (nameMonths != null) {
      fixes.push({ id: p.id, value: nameMonths, source: 'explicit' })
      if (extractedFromName.length < 10) extractedFromName.push(`${nameMonths}mo ← ${p.name}`)
      continue
    }
    const descMonthsRaw = p.description ? extractMonths(p.description) : null
    const descMonths = descMonthsRaw != null && descMonthsRaw >= 1 && descMonthsRaw <= 72 ? descMonthsRaw : null
    if (descMonths != null) {
      fixes.push({ id: p.id, value: descMonths, source: 'explicit' })
      if (fromDesc.length < 10) fromDesc.push(`${descMonths}mo ← [desc] ${p.name}`)
      continue
    }
    const fallback = defaultFromCredential(p.degree_type, p.name)
    if (fallback != null) {
      fixes.push({ id: p.id, value: fallback, source: 'credential' })
      if (fromDefault.length < 10) fromDefault.push(`${fallback}mo ← [default:${p.degree_type}] ${p.name}`)
      continue
    }
    noMatch++
  }

  const explicit = fixes.filter(f => f.source === 'explicit').length
  const credential = fixes.filter(f => f.source === 'credential').length

  console.log(`Recoverable:        ${fixes.length}`)
  console.log(`  explicit (name/desc): ${explicit}`)
  console.log(`  credential default:   ${credential}`)
  console.log(`No match:           ${noMatch}\n`)

  console.log('Sample — explicit from NAME:')
  extractedFromName.forEach(s => console.log(`  ${s.substring(0, 100)}`))
  console.log('\nSample — explicit from DESCRIPTION:')
  fromDesc.forEach(s => console.log(`  ${s.substring(0, 100)}`))
  console.log('\nSample — credential DEFAULT:')
  fromDefault.forEach(s => console.log(`  ${s.substring(0, 100)}`))

  if (applyMode && fixes.length) {
    console.log(`\nApplying ${fixes.length} updates...`)
    let ok = 0, errs = 0
    for (let i = 0; i < fixes.length; i += 200) {
      const batch = fixes.slice(i, i + 200)
      for (const f of batch) {
        const { error } = await supabase.from('programs').update({ duration_months: f.value }).eq('id', f.id)
        if (error) errs++
        else ok++
      }
      process.stdout.write('.')
    }
    console.log(`\n✅ Updated ${ok} (${errs} errors)`)
  } else if (!applyMode) {
    console.log('\n💡 Dry-run. Re-run with --apply to commit.')
  }
}

main().catch(e => { console.error(e); process.exit(1) })
