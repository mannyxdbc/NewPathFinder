#!/usr/bin/env tsx

/**
 * Tier-3 tuition fallback using StatsCan TLAC provincial averages.
 *
 * For every program that has no tuition row AND is not flagged
 * tuition_unpublished, classify the program into a TLAC field of study,
 * look up the provincial average for the program's level (undergrad or
 * grad) for 2024/2025, and insert a tuition row marked as a StatsCan
 * estimate.
 *
 * Source data: data/37100003.csv (undergrad), data/37100004.csv (grad)
 *   Statistics Canada Tables 37-10-0003-01 and 37-10-0004-01
 *
 * Marker: source_url = 'statscan-tlac:<province>:<field>:2024-2025'
 *         per_semester_note = 'Provincial average estimate (Statistics Canada TLAC)'
 *
 * Usage:
 *   npx tsx scripts/backfill-tuition-statscan.ts          # dry-run
 *   npx tsx scripts/backfill-tuition-statscan.ts --apply  # write rows
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'
import Papa from 'papaparse'
import fs from 'fs'
import path from 'path'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

const applyMode = process.argv.includes('--apply')
const REF_YEAR = '2024/2025'

// ---------------------------------------------------------------------------
// Province name normalization (DB → CSV GEO)
// ---------------------------------------------------------------------------
const PROVINCE_MAP: Record<string, string> = {
  ON: 'Ontario', Ontario: 'Ontario',
  BC: 'British Columbia', 'British Columbia': 'British Columbia',
  AB: 'Alberta', Alberta: 'Alberta',
  QC: 'Quebec', Quebec: 'Quebec', Québec: 'Quebec',
  MB: 'Manitoba', Manitoba: 'Manitoba',
  SK: 'Saskatchewan', Saskatchewan: 'Saskatchewan',
  NS: 'Nova Scotia', 'Nova Scotia': 'Nova Scotia',
  NB: 'New Brunswick', 'New Brunswick': 'New Brunswick',
  NL: 'Newfoundland and Labrador', 'Newfoundland and Labrador': 'Newfoundland and Labrador',
  PE: 'Prince Edward Island', PEI: 'Prince Edward Island', 'Prince Edward Island': 'Prince Edward Island',
  YT: 'Yukon', Yukon: 'Yukon',
  NT: 'Northwest Territories', 'Northwest Territories': 'Northwest Territories',
  NU: 'Nunavut', Nunavut: 'Nunavut',
}

function normProvince(p: string | null | undefined): string | null {
  if (!p) return null
  return PROVINCE_MAP[p.trim()] || null
}

// ---------------------------------------------------------------------------
// Field-of-study classifier — program name/degree → TLAC field
// First match wins. Order matters (more specific first).
// ---------------------------------------------------------------------------
type Field =
  | 'Engineering'
  | 'Architecture'
  | 'Education'
  | 'Humanities'
  | 'Law'
  | 'Medicine'
  | 'Nursing'
  | 'Pharmacy'
  | 'Dentistry'
  | 'Veterinary medicine'
  | 'Physical and life sciences and technologies'
  | 'Business, management and public administration'
  | 'Mathematics, computer and information sciences'
  | 'Social and behavioural sciences, and legal studies'
  | 'Visual and performing arts, and communications technologies'
  | 'Agriculture, natural resources and conservation'
  | 'Personal, protective and transportation services'
  | 'Total, field of study'

const CLASSIFIERS: Array<{ field: Field; re: RegExp }> = [
  { field: 'Dentistry', re: /\bdentistry|dental\b/i },
  { field: 'Veterinary medicine', re: /\bveterinary|dvm\b/i },
  { field: 'Pharmacy', re: /\bpharmac/i },
  { field: 'Medicine', re: /\b(medicine|medical|md program|doctor of medicine)\b/i },
  { field: 'Nursing', re: /\bnursing|\bbscn\b|\bmn\b\s|registered nurse/i },
  { field: 'Law', re: /\b(law|legal studies|jd|llb|llm|juris doctor|paralegal)\b/i },
  { field: 'Engineering', re: /\bengineer(ing)?\b|\bbeng\b|\bmeng\b/i },
  { field: 'Architecture', re: /\barchitect/i },
  { field: 'Education', re: /\beducation|teaching|teacher|\bbed\b|\bmed\b\s|early childhood/i },
  { field: 'Mathematics, computer and information sciences',
    re: /\b(computer|software|cybersecurity|data science|informatics|information system|information technology|\bIT\b|artificial intelligence|machine learning|mathematics|statistics|actuarial)\b/i },
  { field: 'Business, management and public administration',
    re: /\b(business|commerce|management|marketing|finance|accounting|economics|mba|bba|bcom|public administration|human resources|hospitality|supply chain|entrepreneurship)\b/i },
  { field: 'Visual and performing arts, and communications technologies',
    re: /\b(fine art|visual art|performing art|music|drama|theatre|theater|dance|film|media|journalism|communication|graphic design|animation|photography|design|architecture technology)\b/i },
  { field: 'Agriculture, natural resources and conservation',
    re: /\b(agricult|forestry|environment|natural resource|conservation|fisher|wildlife|horticult)\b/i },
  { field: 'Personal, protective and transportation services',
    re: /\b(police|policing|criminal justice|firefight|paramedic|culinary|cosmetic|aviation|transport)\b/i },
  { field: 'Social and behavioural sciences, and legal studies',
    re: /\b(psychology|sociology|criminology|anthropology|political science|social work|geography|history of)\b/i },
  { field: 'Humanities',
    re: /\b(english|history|philosophy|literature|languages?|linguistics|classics|religious studies|theology)\b/i },
  { field: 'Physical and life sciences and technologies',
    re: /\b(biology|chemistry|physics|biochem|biotech|life science|earth science|geology|astronomy|kinesiology|neuroscience|microbiology|genetics|anatomy)\b/i },
]

function classify(name: string, degreeType: string | null): Field {
  const hay = `${name} ${degreeType || ''}`
  for (const c of CLASSIFIERS) if (c.re.test(hay)) return c.field
  return 'Total, field of study'
}

// ---------------------------------------------------------------------------
// Grad detection
// ---------------------------------------------------------------------------
const GRAD_RE = /\b(master|phd|ph\.d|doctor|doctoral|graduate certificate|graduate diploma|mba|emba|msc|meng|ma\b|llm|med\b\s*$|mn\b|dphil|m\.?eng|m\.?sc|m\.?a\b)\b/i
function isGrad(name: string, degreeType: string | null): boolean {
  return GRAD_RE.test(`${name} ${degreeType || ''}`)
}

// ---------------------------------------------------------------------------
// Load TLAC CSV → map[province][field] = value (for REF_YEAR)
// ---------------------------------------------------------------------------
interface TlacRow {
  REF_DATE: string
  GEO: string
  'Field of study': string
  VALUE: string
}

function loadTlac(file: string): Record<string, Record<string, number>> {
  const fp = path.join(process.cwd(), 'data', file)
  if (!fs.existsSync(fp)) throw new Error(`Missing CSV: ${fp}`)
  const text = fs.readFileSync(fp, 'utf-8')
  const parsed = Papa.parse<TlacRow>(text, { header: true, skipEmptyLines: true })
  const map: Record<string, Record<string, number>> = {}
  for (const row of parsed.data) {
    if (row.REF_DATE !== REF_YEAR) continue
    if (!row.VALUE || row.VALUE === '..') continue
    const v = parseFloat(row.VALUE)
    if (!isFinite(v) || v <= 0) continue
    if (!map[row.GEO]) map[row.GEO] = {}
    map[row.GEO][row['Field of study']] = v
  }
  return map
}

function lookup(
  tlac: Record<string, Record<string, number>>,
  province: string,
  field: Field,
): number | null {
  const byProv = tlac[province]
  if (!byProv) return null
  if (byProv[field] != null) return byProv[field]
  // Fallback to total field of study for that province
  if (byProv['Total, field of study'] != null) return byProv['Total, field of study']
  return null
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function fetchAll<T = any>(table: string, select: string, filterApply?: (q: any) => any): Promise<T[]> {
  const all: T[] = []
  let from = 0
  while (true) {
    let q = supabase.from(table).select(select).range(from, from + 999)
    if (filterApply) q = filterApply(q)
    const { data, error } = await q
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...(data as any))
    if (data.length < 1000) break
    from += 1000
  }
  return all
}

async function main() {
  console.log('🇨🇦 StatsCan TLAC tuition tier-3 fallback')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  console.log(`  REF_DATE: ${REF_YEAR}`)
  console.log('============================================================\n')

  console.log('Loading CSVs...')
  const undergradTlac = loadTlac('37100003.csv')
  const gradTlac = loadTlac('37100004.csv')
  console.log(`  Undergrad provinces: ${Object.keys(undergradTlac).length}`)
  console.log(`  Grad provinces:      ${Object.keys(gradTlac).length}\n`)

  console.log('Loading schools...')
  const schools = await fetchAll<{ id: string; name: string; state_province: string | null }>(
    'schools', 'id, name, state_province')
  const sMap = new Map(schools.map(s => [s.id, s]))

  console.log('Loading programs without tuition...')
  const programs = await fetchAll<{
    id: string; name: string; school_id: string; degree_type: string | null;
    tuition_unpublished: boolean | null
  }>('programs', 'id, name, school_id, degree_type, tuition_unpublished')

  console.log('Loading existing tuition rows...')
  const existing = await fetchAll<{ program_id: string }>('tuition', 'program_id')
  const haveTuition = new Set(existing.map(e => e.program_id))

  const candidates = programs.filter(p => !haveTuition.has(p.id) && !p.tuition_unpublished)
  console.log(`\nTotal programs:      ${programs.length}`)
  console.log(`Already have tuition:${haveTuition.size}`)
  console.log(`Unpublished flagged: ${programs.filter(p => p.tuition_unpublished).length}`)
  console.log(`Candidates:          ${candidates.length}\n`)

  type Insert = {
    program_id: string
    total_tuition: number
    currency: 'CAD'
    academic_year: string
    source_url: string
    per_semester_note: string
  }
  const inserts: Insert[] = []
  const skipped: Array<{ reason: string; name: string; school: string }> = []
  const byField = new Map<string, number>()
  const byProvince = new Map<string, number>()

  for (const p of candidates) {
    const school = sMap.get(p.school_id)
    if (!school) { skipped.push({ reason: 'no-school', name: p.name, school: '?' }); continue }
    const province = normProvince(school.state_province)
    if (!province) { skipped.push({ reason: 'no-province', name: p.name, school: school.name }); continue }
    const grad = isGrad(p.name, p.degree_type)
    const tlac = grad ? gradTlac : undergradTlac
    const field = classify(p.name, p.degree_type)
    const value = lookup(tlac, province, field)
    if (!value) { skipped.push({ reason: `no-tlac:${province}:${field}`, name: p.name, school: school.name }); continue }

    inserts.push({
      program_id: p.id,
      total_tuition: Math.round(value),
      currency: 'CAD',
      academic_year: REF_YEAR,
      source_url: `statscan-tlac:${grad ? 'grad' : 'undergrad'}:${province}:${field}:${REF_YEAR}`,
      per_semester_note: 'Provincial average estimate (Statistics Canada TLAC)',
    })
    byField.set(field, (byField.get(field) || 0) + 1)
    byProvince.set(province, (byProvince.get(province) || 0) + 1)
  }

  console.log(`Will insert: ${inserts.length}`)
  console.log(`Skipped:     ${skipped.length}\n`)

  console.log('By field:')
  ;[...byField.entries()].sort((a, b) => b[1] - a[1]).forEach(([f, n]) =>
    console.log(`  ${f.substring(0, 55).padEnd(57)} ${n}`))

  console.log('\nBy province:')
  ;[...byProvince.entries()].sort((a, b) => b[1] - a[1]).forEach(([p, n]) =>
    console.log(`  ${p.padEnd(30)} ${n}`))

  console.log('\nSample inserts (first 10):')
  inserts.slice(0, 10).forEach(i => {
    const p = candidates.find(c => c.id === i.program_id)
    const s = sMap.get(p!.school_id)
    console.log(`  $${i.total_tuition.toString().padStart(6)}  ${(s?.name || '').substring(0, 30).padEnd(32)} ${p!.name.substring(0, 60)}`)
  })

  if (skipped.length) {
    const reasonCounts = new Map<string, number>()
    for (const s of skipped) reasonCounts.set(s.reason, (reasonCounts.get(s.reason) || 0) + 1)
    console.log('\nSkip reasons:')
    ;[...reasonCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([r, n]) =>
      console.log(`  ${r.padEnd(50)} ${n}`))
  }

  if (applyMode && inserts.length) {
    console.log(`\nInserting ${inserts.length} tuition rows...`)
    let ok = 0, errs = 0
    for (let i = 0; i < inserts.length; i += 200) {
      const batch = inserts.slice(i, i + 200)
      const { error } = await supabase.from('tuition').upsert(batch, { onConflict: 'program_id' })
      if (error) { errs++; console.log(`  ERR batch ${i}: ${error.message}`) }
      else ok += batch.length
      process.stdout.write('.')
    }
    console.log(`\n✅ Inserted/upserted ${ok} (${errs} errors)`)
  } else if (!applyMode) {
    console.log('\n💡 Dry-run. Re-run with --apply to write.')
  }
}

main().catch(e => { console.error(e); process.exit(1) })
