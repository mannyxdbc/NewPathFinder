#!/usr/bin/env tsx

/**
 * Tier-3 admission requirements fallback using hand-curated typical
 * requirements by degree level + field + (Canadian) common practice.
 *
 * No public dataset like StatsCan TLAC exists for admission requirements,
 * so this script ships a conservative ruleset that matches the lowest
 * common denominator a Canadian post-secondary program of that level
 * publishes. Every row is marked with a clear "[Estimate]" prefix in
 * other_requirements so the UI can render an "estimate — verify with
 * school" badge.
 *
 * Detection:
 *   1. Skip programs that already have an admission_requirements row.
 *   2. Skip programs flagged tuition_unpublished (they're typically
 *      apprenticeships / con-ed where formal reqs don't apply).
 *   3. Classify level: certificate | diploma | bachelor | master | doctorate
 *      from program.degree_type, falling back to name regex.
 *   4. Classify field with the same TLAC classifier used for tuition.
 *   5. Apply level-based defaults (GPA, English, prereqs) and merge in
 *      field-specific add-ons (engineering needs Grade 12 math/physics, etc.)
 *
 * Honesty markers:
 *   - other_requirements always begins with "[Estimate — typical entry
 *     requirements for this program type. Verify with school.]"
 *
 * Usage:
 *   npx tsx scripts/backfill-reqs-curated.ts          # dry-run
 *   npx tsx scripts/backfill-reqs-curated.ts --apply  # write rows
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

const applyMode = process.argv.includes('--apply')
const ESTIMATE_PREFIX =
  '[Estimate — typical entry requirements for this program type. Verify with school.]'

// ---------------------------------------------------------------------------
// Level detection
// ---------------------------------------------------------------------------
type Level = 'certificate' | 'diploma' | 'bachelor' | 'master' | 'doctorate'

function detectLevel(degreeType: string | null, name: string): Level {
  const hay = `${degreeType || ''} ${name}`.toLowerCase()
  if (/\b(phd|ph\.d|doctor of philosophy|doctorate|dphil|edd)\b/.test(hay)) return 'doctorate'
  if (/\b(master|msc|m\.sc|ma\b|m\.a|meng|m\.eng|mba|emba|llm|med\b|m\.ed|mn\b|march|m\.arch|graduate certificate|graduate diploma|post.?graduate)\b/.test(hay)) return 'master'
  if (/\b(bachelor|bsc|b\.sc|bba|b\.b\.a|bcom|b\.com|beng|b\.eng|ba\b|b\.a|bfa|b\.f\.a|bed|b\.ed|honours|honors|undergraduate degree|baccalaureate)\b/.test(hay)) return 'bachelor'
  if (/\b(advanced diploma|ontario college diploma|diploma)\b/.test(hay)) return 'diploma'
  return 'certificate'
}

// ---------------------------------------------------------------------------
// Field classifier (same buckets as TLAC)
// ---------------------------------------------------------------------------
type Field =
  | 'engineering' | 'nursing' | 'business' | 'computer'
  | 'science' | 'arts' | 'education' | 'trades' | 'health' | 'law' | 'general'

function classifyField(name: string, degreeType: string | null): Field {
  const hay = `${name} ${degreeType || ''}`.toLowerCase()
  if (/\b(engineer|beng|meng)\b/.test(hay)) return 'engineering'
  if (/\b(nurs|bscn|registered nurse)\b/.test(hay)) return 'nursing'
  if (/\b(medic|dental|pharmac|veterinary|kinesiology|paramedic|health|biomed|radiograph|sonograph)\b/.test(hay)) return 'health'
  if (/\b(law|jd|llb|llm|paralegal|legal)\b/.test(hay)) return 'law'
  if (/\b(business|commerce|management|marketing|finance|accounting|economics|mba|bba|bcom|hr|hospitality)\b/.test(hay)) return 'business'
  if (/\b(computer|software|cybersecurity|data science|informatics|it\b|programming)\b/.test(hay)) return 'computer'
  if (/\b(biology|chemistry|physics|math|statistics|biotech|life science|earth science|geology)\b/.test(hay)) return 'science'
  if (/\b(art|music|drama|theatre|film|design|animation|photography|media|journalism)\b/.test(hay)) return 'arts'
  if (/\b(education|teaching|teacher|early childhood)\b/.test(hay)) return 'education'
  if (/\b(welding|carpentry|plumbing|electrician|hvac|trades|automotive|machinist|millwright|culinary)\b/.test(hay)) return 'trades'
  return 'general'
}

// ---------------------------------------------------------------------------
// Reqs templates per level
// ---------------------------------------------------------------------------
interface Reqs {
  gpa_minimum: number | null
  english_test_required: 'required' | 'waived_for_native_speakers'
  english_test_types: string
  english_min_score: number | null
  other_requirements: string
}

function baseReqs(level: Level): Reqs {
  switch (level) {
    case 'doctorate':
      return {
        gpa_minimum: 3.3,
        english_test_required: 'required',
        english_test_types: 'IELTS, TOEFL iBT',
        english_min_score: 7.0,
        other_requirements:
          'Master\'s degree (or equivalent) in a relevant field with minimum B+ average. ' +
          'Typically requires letters of reference, statement of research interest, and supervisor commitment.',
      }
    case 'master':
      return {
        gpa_minimum: 3.0,
        english_test_required: 'required',
        english_test_types: 'IELTS, TOEFL iBT',
        english_min_score: 6.5,
        other_requirements:
          'Four-year bachelor\'s degree (or equivalent) in a relevant field with minimum B average. ' +
          'Typically requires letters of reference and statement of intent.',
      }
    case 'bachelor':
      return {
        gpa_minimum: null,
        english_test_required: 'required',
        english_test_types: 'IELTS, TOEFL iBT',
        english_min_score: 6.5,
        other_requirements:
          'Provincial secondary school diploma (e.g. OSSD in Ontario) with Grade 12 English at the U/M (or equivalent) level. ' +
          'Six Grade 12 university-preparation courses typically required, with minimum 65–75% average depending on competitiveness.',
      }
    case 'diploma':
      return {
        gpa_minimum: null,
        english_test_required: 'required',
        english_test_types: 'IELTS, TOEFL iBT',
        english_min_score: 6.0,
        other_requirements:
          'Provincial secondary school diploma (e.g. OSSD in Ontario) with Grade 12 English (College or University level). ' +
          'Mature student admission typically available.',
      }
    case 'certificate':
    default:
      return {
        gpa_minimum: null,
        english_test_required: 'required',
        english_test_types: 'IELTS, TOEFL iBT',
        english_min_score: 6.0,
        other_requirements:
          'Provincial secondary school diploma (e.g. OSSD in Ontario) or equivalent, with Grade 12 English (College or University level). ' +
          'Mature student admission typically available.',
      }
  }
}

function fieldAddon(field: Field, level: Level): string {
  if (level === 'doctorate' || level === 'master') {
    if (field === 'business') return 'Some programs require GMAT/GRE scores and 2+ years of work experience.'
    if (field === 'engineering') return 'Bachelor of Engineering or related quantitative degree typically required.'
    if (field === 'law') return 'LSAT typically required for JD; bachelor\'s degree in any field.'
    if (field === 'health' || field === 'nursing') return 'Relevant clinical or research background typically expected.'
    return ''
  }
  if (level === 'bachelor') {
    if (field === 'engineering') return 'Grade 12 Advanced Functions, Calculus & Vectors, Physics, and Chemistry typically required.'
    if (field === 'science') return 'Grade 12 Advanced Functions plus two of Biology, Chemistry, or Physics typically required.'
    if (field === 'computer') return 'Grade 12 Advanced Functions typically required; Calculus & Vectors recommended.'
    if (field === 'business') return 'Grade 12 Mathematics (M or U level) typically required.'
    if (field === 'nursing' || field === 'health') return 'Grade 12 Biology and Chemistry typically required.'
    return ''
  }
  // diploma / certificate
  if (field === 'engineering' || field === 'science' || field === 'computer') return 'Grade 12 Math (College or University level) typically required.'
  if (field === 'nursing' || field === 'health') return 'Grade 12 Biology typically required; some programs require Chemistry.'
  if (field === 'trades') return 'Some programs require Grade 12 Math and a mechanical aptitude assessment.'
  return ''
}

function buildReqs(name: string, degreeType: string | null): Reqs {
  const level = detectLevel(degreeType, name)
  const field = classifyField(name, degreeType)
  const base = baseReqs(level)
  const addon = fieldAddon(field, level)
  return {
    ...base,
    other_requirements: `${ESTIMATE_PREFIX} ${base.other_requirements}${addon ? ' ' + addon : ''}`,
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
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
  console.log('🇨🇦 Curated admission requirements tier-3 fallback')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  console.log('============================================================\n')

  console.log('Loading programs...')
  const programs = await fetchAll<{
    id: string; name: string; degree_type: string | null; tuition_unpublished: boolean | null
  }>('programs', 'id, name, degree_type, tuition_unpublished')

  console.log('Loading existing admission_requirements...')
  const existing = await fetchAll<{ program_id: string }>('admission_requirements', 'program_id')
  const haveReqs = new Set(existing.map(e => e.program_id))

  const candidates = programs.filter(p => !haveReqs.has(p.id) && !p.tuition_unpublished)
  console.log(`\nTotal programs:      ${programs.length}`)
  console.log(`Already have reqs:   ${haveReqs.size}`)
  console.log(`Unpublished flagged: ${programs.filter(p => p.tuition_unpublished).length}`)
  console.log(`Candidates:          ${candidates.length}\n`)

  type Insert = {
    program_id: string
    gpa_minimum: number | null
    english_test_required: string
    english_test_types: string
    english_min_score: number | null
    other_requirements: string
  }
  const inserts: Insert[] = []
  const byLevel = new Map<string, number>()

  for (const p of candidates) {
    const r = buildReqs(p.name, p.degree_type)
    const level = detectLevel(p.degree_type, p.name)
    byLevel.set(level, (byLevel.get(level) || 0) + 1)
    inserts.push({
      program_id: p.id,
      gpa_minimum: r.gpa_minimum,
      english_test_required: r.english_test_required,
      english_test_types: r.english_test_types,
      english_min_score: r.english_min_score,
      other_requirements: r.other_requirements,
    })
  }

  console.log(`Will insert: ${inserts.length}\n`)
  console.log('By level:')
  ;[...byLevel.entries()].sort((a, b) => b[1] - a[1]).forEach(([l, n]) =>
    console.log(`  ${l.padEnd(15)} ${n}`))

  console.log('\nSample (first 5):')
  inserts.slice(0, 5).forEach(i => {
    const p = candidates.find(c => c.id === i.program_id)!
    console.log(`  - ${p.name.substring(0, 60)}`)
    console.log(`    gpa=${i.gpa_minimum} ielts=${i.english_min_score}`)
    console.log(`    ${i.other_requirements.substring(0, 140)}...`)
  })

  if (applyMode && inserts.length) {
    console.log(`\nUpserting ${inserts.length} rows...`)
    let ok = 0, errs = 0
    for (let i = 0; i < inserts.length; i += 200) {
      const batch = inserts.slice(i, i + 200)
      const { error } = await supabase
        .from('admission_requirements')
        .upsert(batch, { onConflict: 'program_id' })
      if (error) { errs++; console.log(`  ERR batch ${i}: ${error.message}`) }
      else ok += batch.length
      process.stdout.write('.')
    }
    console.log(`\n✅ Inserted ${ok} (${errs} errors)`)
  } else if (!applyMode) {
    console.log('\n💡 Dry-run. Re-run with --apply to write.')
  }
}

main().catch(e => { console.error(e); process.exit(1) })
