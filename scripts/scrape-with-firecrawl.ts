#!/usr/bin/env tsx

/**
 * CLI script to scrape Canadian university programs using Firecrawl
 * and import them into Supabase.
 *
 * Usage:
 *   npx tsx scripts/scrape-with-firecrawl.ts                     # dry-run all Canadian universities
 *   npx tsx scripts/scrape-with-firecrawl.ts --apply              # import to Supabase
 *   npx tsx scripts/scrape-with-firecrawl.ts --province BC        # only BC universities
 *   npx tsx scripts/scrape-with-firecrawl.ts --province BC,ON     # BC and Ontario
 *   npx tsx scripts/scrape-with-firecrawl.ts --university "UBC"   # single university (partial match)
 *   npx tsx scripts/scrape-with-firecrawl.ts --list-only          # just list programs, no details
 *   npx tsx scripts/scrape-with-firecrawl.ts --max 10             # max programs per school
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import {
  FirecrawlScraper,
  ScrapedProgram,
  CANADIAN_UNIVERSITIES,
  CANADIAN_COLLEGES,
  ALL_CANADIAN_SCHOOLS,
  UniversityConfig,
} from '../lib/scrapers/firecrawl-scraper'
import { programSlug, schoolSlug } from '../lib/utils/slugify'
import { getSchoolWebsite } from '../lib/utils/school-websites'

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

const args = process.argv.slice(2)

function getArg(flag: string): string | undefined {
  const idx = args.indexOf(flag)
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : undefined
}

const applyMode = args.includes('--apply')
const listOnly = args.includes('--list-only')
const collegesOnly = args.includes('--colleges-only')
const universitiesOnly = args.includes('--universities-only')
const provinceFilter = getArg('--province')?.split(',')
const universityFilter = getArg('--university')
const maxPrograms = parseInt(getArg('--max') || '50', 10)

// ---------------------------------------------------------------------------
// Supabase import logic
// ---------------------------------------------------------------------------

interface ImportStats {
  schoolsCreated: number
  schoolsExisting: number
  programsCreated: number
  programsUpdated: number
  programsSkipped: number
  requirementsUpserted: number
  tuitionUpserted: number
  errors: string[]
}

async function importToSupabase(
  supabase: SupabaseClient,
  allResults: { university: string; programs: ScrapedProgram[] }[]
): Promise<ImportStats> {
  const stats: ImportStats = {
    schoolsCreated: 0,
    schoolsExisting: 0,
    programsCreated: 0,
    programsUpdated: 0,
    programsSkipped: 0,
    requirementsUpserted: 0,
    tuitionUpserted: 0,
    errors: [],
  }

  // Fetch program levels
  const { data: levels } = await supabase.from('program_levels').select('id, name')
  if (!levels || levels.length === 0) {
    stats.errors.push('Program levels not found in database')
    return stats
  }
  const levelMap = new Map(levels.map(l => [l.name, l.id]))

  for (const { university, programs } of allResults) {
    if (programs.length === 0) continue

    console.log(`\n📥 Importing ${programs.length} programs for ${university}...`)

    // 1. Upsert school
    let { data: school } = await supabase
      .from('schools')
      .select('id')
      .eq('name', university)
      .single()

    if (!school) {
      const website = getSchoolWebsite(university)
      const config = ALL_CANADIAN_SCHOOLS.find(u => u.name === university)
      const { data: newSchool, error } = await supabase
        .from('schools')
        .insert({
          name: university,
          slug: schoolSlug(university),
          website,
          state_province: config?.province || null,
          country: 'CA',
        })
        .select()
        .single()

      if (error) {
        stats.errors.push(`School insert failed for ${university}: ${error.message}`)
        continue
      }
      school = newSchool
      stats.schoolsCreated++
      console.log(`  + Created school: ${university}`)
    } else {
      stats.schoolsExisting++
    }

    if (!school) continue

    // 2. Import each program
    for (const prog of programs) {
      try {
        const levelId = levelMap.get(prog.level)
        if (!levelId) {
          stats.programsSkipped++
          continue
        }

        const slug = programSlug(prog.name, prog.degreeType)

        // Check if program exists
        const { data: existing } = await supabase
          .from('programs')
          .select('id')
          .eq('school_id', school.id)
          .eq('slug', slug)
          .single()

        let programId: string

        if (existing) {
          // Update description if we scraped a better one
          if (prog.description) {
            await supabase
              .from('programs')
              .update({
                description: prog.description,
                admissions_url: prog.url,
                last_verified_at: new Date().toISOString(),
              })
              .eq('id', existing.id)
          }
          programId = existing.id
          stats.programsUpdated++
        } else {
          // Determine duration
          let durationMonths = 24
          if (prog.duration) {
            const numMatch = prog.duration.match(/(\d+)/)
            if (numMatch) {
              const num = parseInt(numMatch[1])
              if (prog.duration.includes('year')) durationMonths = num * 12
              else if (prog.duration.includes('semester')) durationMonths = num * 4
              else durationMonths = num
            }
          } else if (prog.degreeType === 'PhD') {
            durationMonths = 48
          }

          const { data: newProg, error: progError } = await supabase
            .from('programs')
            .insert({
              school_id: school.id,
              level_id: levelId,
              name: prog.name,
              slug,
              description: prog.description || `${prog.name} at ${university}.`,
              degree_type: prog.degreeType,
              format: 'full-time',
              duration_months: durationMonths,
              admissions_url: prog.url,
              data_source: 'scraped',
              is_published: true,
            })
            .select()
            .single()

          if (progError) {
            stats.errors.push(`Program insert failed: ${prog.name} at ${university}: ${progError.message}`)
            continue
          }
          programId = newProg.id
          stats.programsCreated++
        }

        // 3. Upsert admission requirements
        if (prog.admissionRequirements) {
          const reqs = prog.admissionRequirements
          const gpaNum = reqs.gpaMinimum ? parseGpa(reqs.gpaMinimum) : null

          const reqData: Record<string, any> = {
            program_id: programId,
            ...(gpaNum !== null && { gpa_minimum: gpaNum }),
            ...(reqs.lorCount && { lor_count: reqs.lorCount }),
            ...(reqs.sopRequired !== undefined && { sop_required: reqs.sopRequired }),
            ...(reqs.toeflMinimum && { english_min_score: reqs.toeflMinimum }),
            ...(reqs.englishTestRequired !== undefined && {
              english_test_required: reqs.englishTestRequired ? 'required' : 'not_required',
            }),
            ...(reqs.greRequired !== undefined && {
              gmat_gre_required: reqs.greRequired ? 'required' : (reqs.gmatRequired ? 'required' : 'optional'),
            }),
            ...(reqs.workExperience && {
              work_exp_years_min: parseInt(reqs.workExperience.match(/(\d+)/)?.[1] || '0'),
            }),
            ...(reqs.otherRequirements && reqs.otherRequirements.length > 0 && {
              other_requirements: reqs.otherRequirements.join('; '),
            }),
            last_verified_at: new Date().toISOString(),
          }

          // English test types
          const testTypes: string[] = []
          if (reqs.toeflMinimum) testTypes.push(`TOEFL ${reqs.toeflMinimum}`)
          if (reqs.ieltsMinimum) testTypes.push(`IELTS ${reqs.ieltsMinimum}`)
          if (testTypes.length > 0) reqData.english_test_types = testTypes.join(', ')

          const { error: reqError } = await supabase
            .from('admission_requirements')
            .upsert(reqData, { onConflict: 'program_id' })

          if (reqError) {
            stats.errors.push(`Requirements upsert failed for ${prog.name}: ${reqError.message}`)
          } else {
            stats.requirementsUpserted++
          }
        }

        // 4. Upsert tuition
        if (prog.tuition && (prog.tuition.domestic || prog.tuition.international)) {
          const { error: tuitionError } = await supabase
            .from('tuition')
            .upsert({
              program_id: programId,
              total_tuition: prog.tuition.domestic || prog.tuition.international || null,
              currency: prog.tuition.currency || 'CAD',
              academic_year: '2025-2026',
              source_url: prog.url,
              last_verified_at: new Date().toISOString(),
            }, { onConflict: 'program_id' })

          if (tuitionError) {
            stats.errors.push(`Tuition upsert failed for ${prog.name}: ${tuitionError.message}`)
          } else {
            stats.tuitionUpserted++
          }
        }

      } catch (err: any) {
        stats.errors.push(`${prog.name} at ${university}: ${err.message}`)
      }
    }
  }

  return stats
}

/** Parse GPA strings like "3.0", "B+", "A-" to numeric 4.0-scale */
function parseGpa(value: string): number | null {
  const num = parseFloat(value)
  if (!isNaN(num) && num <= 4.0) return num

  const letterMap: Record<string, number> = {
    'A+': 4.0, 'A': 4.0, 'A-': 3.7,
    'B+': 3.3, 'B': 3.0, 'B-': 2.7,
    'C+': 2.3, 'C': 2.0,
  }
  const trimmed = value.trim().toUpperCase()
  return letterMap[trimmed] ?? null
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('🔥 ScholarPath — Firecrawl University Scraper\n')
  console.log('='.repeat(60))

  if (!applyMode) {
    console.log('  MODE: DRY RUN (use --apply to import to database)')
  } else {
    console.log('  MODE: APPLY — will write to Supabase')
  }
  if (provinceFilter) console.log(`  Provinces: ${provinceFilter.join(', ')}`)
  if (universityFilter) console.log(`  University filter: "${universityFilter}"`)
  console.log(`  Max programs per school: ${maxPrograms}`)
  console.log(`  Scrape details: ${!listOnly}`)
  console.log('='.repeat(60))

  // Filter schools
  let universities: UniversityConfig[]
  if (collegesOnly) {
    universities = CANADIAN_COLLEGES
  } else if (universitiesOnly) {
    universities = CANADIAN_UNIVERSITIES
  } else {
    universities = ALL_CANADIAN_SCHOOLS
  }
  if (provinceFilter) {
    universities = universities.filter(u => provinceFilter.includes(u.province || ''))
  }
  if (universityFilter) {
    const lower = universityFilter.toLowerCase()
    universities = universities.filter(u => u.name.toLowerCase().includes(lower))
  }

  if (universities.length === 0) {
    console.error('\n❌ No schools matched your filters.')
    process.exit(1)
  }

  const label = collegesOnly ? 'colleges' : universitiesOnly ? 'universities' : 'schools'
  console.log(`\n🎯 Will scrape ${universities.length} ${label}:\n`)
  universities.forEach(u => console.log(`   • ${u.name} (${u.province})`))

  // Scrape
  const scraper = new FirecrawlScraper()
  const results: { university: string; programs: ScrapedProgram[] }[] = []
  const scrapeErrors: string[] = []

  for (const uni of universities) {
    try {
      const programs = await scraper.scrapeUniversity(uni, {
        maxPrograms: maxPrograms,
        scrapeDetails: !listOnly,
      })
      results.push({ university: uni.name, programs })
    } catch (err: any) {
      console.error(`\n❌ ${uni.name}: ${err.message}`)
      scrapeErrors.push(`${uni.name}: ${err.message}`)
    }

    // Delay between universities
    await new Promise(r => setTimeout(r, 1000))
  }

  // Print scrape summary
  console.log('\n' + '='.repeat(60))
  console.log('📊 SCRAPE RESULTS')
  console.log('='.repeat(60))
  let totalPrograms = 0
  let withReqs = 0
  let withTuition = 0

  for (const { university, programs } of results) {
    const reqCount = programs.filter(p => p.admissionRequirements).length
    const tuitionCount = programs.filter(p => p.tuition).length
    totalPrograms += programs.length
    withReqs += reqCount
    withTuition += tuitionCount
    console.log(`  ${university}: ${programs.length} programs (${reqCount} with reqs, ${tuitionCount} with tuition)`)
  }

  console.log(`\n  TOTAL: ${totalPrograms} programs, ${withReqs} with requirements, ${withTuition} with tuition`)
  if (scrapeErrors.length > 0) {
    console.log(`  ERRORS: ${scrapeErrors.length}`)
    scrapeErrors.forEach(e => console.warn(`    - ${e}`))
  }
  console.log('='.repeat(60))

  // Print a sample of scraped data
  if (totalPrograms > 0) {
    console.log('\n📋 Sample programs:')
    const sample = results.flatMap(r => r.programs).slice(0, 5)
    for (const prog of sample) {
      console.log(`\n  ${prog.name} (${prog.degreeType}) — ${prog.university}`)
      if (prog.description) console.log(`    ${prog.description.substring(0, 120)}...`)
      if (prog.admissionRequirements) {
        const r = prog.admissionRequirements
        const parts: string[] = []
        if (r.gpaMinimum) parts.push(`GPA: ${r.gpaMinimum}`)
        if (r.toeflMinimum) parts.push(`TOEFL: ${r.toeflMinimum}`)
        if (r.ieltsMinimum) parts.push(`IELTS: ${r.ieltsMinimum}`)
        if (r.lorCount) parts.push(`LoR: ${r.lorCount}`)
        if (r.sopRequired) parts.push('SoP required')
        if (r.greRequired) parts.push('GRE required')
        if (r.otherRequirements) parts.push(r.otherRequirements.join(', '))
        if (parts.length > 0) console.log(`    Reqs: ${parts.join(' | ')}`)
      }
      if (prog.tuition) {
        console.log(`    Tuition: $${prog.tuition.domestic || '?'} domestic, $${prog.tuition.international || '?'} intl (${prog.tuition.currency})`)
      }
    }
  }

  // Import to Supabase if --apply
  if (applyMode && totalPrograms > 0) {
    console.log('\n\n🗄️  Importing to Supabase...')

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

    if (!supabaseUrl || !supabaseKey) {
      console.error('❌ NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set in .env.local')
      process.exit(1)
    }

    const supabase = createClient(supabaseUrl, supabaseKey)
    const stats = await importToSupabase(supabase, results)

    console.log('\n' + '='.repeat(60))
    console.log('📊 IMPORT SUMMARY')
    console.log('='.repeat(60))
    console.log(`  Schools created:        ${stats.schoolsCreated}`)
    console.log(`  Schools existing:       ${stats.schoolsExisting}`)
    console.log(`  Programs created:       ${stats.programsCreated}`)
    console.log(`  Programs updated:       ${stats.programsUpdated}`)
    console.log(`  Programs skipped:       ${stats.programsSkipped}`)
    console.log(`  Requirements upserted:  ${stats.requirementsUpserted}`)
    console.log(`  Tuition upserted:       ${stats.tuitionUpserted}`)
    if (stats.errors.length > 0) {
      console.log(`  Errors: ${stats.errors.length}`)
      stats.errors.forEach(e => console.warn(`    - ${e}`))
    }
    console.log('='.repeat(60))
  } else if (!applyMode && totalPrograms > 0) {
    console.log('\n💡 Run with --apply to import these programs to Supabase.')
  }
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
