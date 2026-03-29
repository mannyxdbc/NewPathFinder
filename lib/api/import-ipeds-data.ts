import { IPEDSFetcher } from './ipeds-fetcher'
import { createClient } from '@supabase/supabase-js'
import { programSlug, schoolSlug } from '../utils/slugify'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export async function importIPEDSUniversities() {
  const supabase = createClient(supabaseUrl, supabaseKey)
  const fetcher = new IPEDSFetcher()

  console.log('🇺🇸 Starting IPEDS university import...\n')
  console.log('=' .repeat(60))

  try {
    // Fetch all data
    const institutions = await fetcher.fetchInstitutions()
    const tuitionData = await fetcher.fetchTuitionData(institutions.map(i => i.unitId))
    const programsData = await fetcher.fetchCompletionsData(institutions.map(i => i.unitId))
    const admissionsData = await fetcher.fetchAdmissionsData(institutions.map(i => i.unitId))

    // Get program levels
    const { data: levels } = await supabase
      .from('program_levels')
      .select('id, name')

    if (!levels || levels.length === 0) {
      console.error('❌ Program levels not found in database')
      return
    }

    const levelMap = new Map(levels.map(l => [l.name, l.id]))

    let totalSchools = 0
    let totalPrograms = 0
    let totalErrors = 0

    for (const institution of institutions) {
      console.log(`\n🏛️  Processing: ${institution.name}`)

      // 1. Create or get school
      let { data: school } = await supabase
        .from('schools')
        .select('id')
        .eq('name', institution.name)
        .single()

      if (!school) {
        const { data: newSchool, error } = await supabase
          .from('schools')
          .insert({
            name: institution.name,
            slug: schoolSlug(institution.name),
            city: institution.city,
            state_province: institution.state,
            country: 'US',
            website: institution.website,
            ipeds_unit_id: institution.unitId,
          })
          .select()
          .single()

        if (error) {
          console.error(`  ❌ Error creating school:`, error.message)
          totalErrors++
          continue
        }

        school = newSchool
        totalSchools++
        console.log(`  ✓ Created school: ${institution.name}`)
      } else {
        console.log(`  ✓ School exists: ${institution.name}`)
      }

      if (!school) {
        console.error(`  ❌ School is null after insert, skipping: ${institution.name}`)
        continue
      }

      // 2. Get programs for this institution
      const institutionPrograms = programsData.filter(p => p.unitId === institution.unitId)
      const institutionTuition = tuitionData.find(t => t.unitId === institution.unitId)
      const institutionAdmissions = admissionsData.find(a => a.unitId === institution.unitId)

      // 3. Import programs
      for (const program of institutionPrograms) {
        try {
          // Check if program exists
          const { data: existingProgram } = await supabase
            .from('programs')
            .select('id')
            .eq('school_id', school.id)
            .eq('name', program.programName)
            .single()

          if (existingProgram) {
            console.log(`    • ${program.programName} (already exists)`)
            continue
          }

          // Determine program level
          let programLevel = 'graduate'
          if (program.awardLevel.includes('Bachelor')) {
            programLevel = 'undergraduate'
          } else if (program.awardLevel.includes('Doctor') || program.awardLevel.includes('PhD')) {
            programLevel = 'graduate'
          } else if (program.awardLevel.includes('Master')) {
            programLevel = 'graduate'
          }

          const levelId = levelMap.get(programLevel)
          if (!levelId) {
            console.error(`    ❌ Level not found for: ${programLevel}`)
            continue
          }

          // Determine duration and degree type
          let durationMonths = 48 // Default 4 years for undergrad
          let degreeType = program.awardLevel

          if (programLevel === 'graduate') {
            if (program.awardLevel.includes('Doctor') || program.awardLevel.includes('PhD')) {
              durationMonths = 60 // 5 years for PhD
              degreeType = 'PhD'
            } else {
              durationMonths = 24 // 2 years for Masters
              degreeType = 'MS' // Will be overridden by specific degrees

              // Map common programs to degree types
              if (program.programName.includes('Business Administration')) {
                degreeType = 'MBA'
              } else if (program.programName.includes('Engineering')) {
                degreeType = 'MEng'
              } else if (program.programName.includes('Computer Science') || program.programName.includes('Data Science')) {
                degreeType = 'MS'
              }
            }
          } else {
            degreeType = 'BS'
            if (program.programName.includes('Engineering')) {
              degreeType = 'BSE'
            } else if (program.programName.includes('Arts')) {
              degreeType = 'BA'
            }
          }

          // Create program
          const { data: newProgram, error: programError } = await supabase
            .from('programs')
            .insert({
              school_id: school.id,
              level_id: levelId,
              name: program.programName,
              slug: programSlug(program.programName, degreeType),
              description: `${program.programName} program at ${institution.name}. ${institution.control} university located in ${institution.city}, ${institution.state}.`,
              degree_type: degreeType,
              format: 'full-time',
              duration_months: durationMonths,
              credit_hours: programLevel === 'graduate' ? 36 : 120,
              data_source: 'ipeds',
              is_published: true,
              cip_code: program.cipCode,
            })
            .select()
            .single()

          if (programError) {
            console.error(`    ❌ Error creating program: ${programError.message}`)
            totalErrors++
            continue
          }

          // Add tuition — use curated program-level tuition if available,
          // otherwise fall back to institution-level grad estimate.
          if (newProgram) {
            let totalTuition: number | null = null

            if (program.tuition) {
              // Curated program-specific total cost (preferred)
              totalTuition = program.tuition
            } else if (institutionTuition) {
              // Fallback: institution-level tuition × grad multiplier × years
              const baseTuition = institution.control === 'Public'
                ? institutionTuition.outOfStateTuition  // Use out-of-state as conservative estimate
                : institutionTuition.outOfStateTuition
              totalTuition = Math.round(baseTuition * 1.3 * (durationMonths / 12))
            }

            if (totalTuition && totalTuition > 0) {
              await supabase.from('tuition').insert({
                program_id: newProgram.id,
                total_tuition: totalTuition,
                currency: 'USD',
                academic_year: institutionTuition?.year ?? '2024-2025',
                source_url: 'https://nces.ed.gov/ipeds',
              })
            }
          }

          // Add grad admission requirements differentiated by program type and school tier
          if (newProgram && programLevel === 'graduate') {
            const isMBA = degreeType === 'MBA'
            // Elite schools (Ivies, MIT, Stanford, UChicago, Northwestern, Duke, CMU) require higher GPA
            const eliteUnitIds = new Set(['166027','190150','164988','216339','215062','190415','215293','182670','144050','181464','155317','243744'])
            const gpaMin = eliteUnitIds.has(institution.unitId) ? 3.5 : 3.2

            await supabase.from('admission_requirements').insert({
              program_id: newProgram.id,
              gpa_minimum: gpaMin,
              gpa_average: institutionAdmissions?.gpaAverage ?? null,
              gmat_gre_required: isMBA ? 'required' : 'optional',
              lor_count: 3,
              sop_required: true,
              // MBA programs require prior work experience
              ...(isMBA ? { work_exp_years_min: 2, work_exp_years_avg: eliteUnitIds.has(institution.unitId) ? 5 : 4 } : {}),
            })
          }

          // Add admissions contact for this program
          if (newProgram) {
            const admissionsLabel = programLevel === 'graduate' ? 'Graduate Admissions' : 'Undergraduate Admissions'
            const { error: advisorError } = await supabase.from('program_advisors').insert({
              program_id: newProgram.id,
              name: `${institution.name} ${admissionsLabel}`,
              title: 'Admissions Office',
              role_type: 'admissions_office',
            })
            if (advisorError) console.error(`    ⚠ Advisor insert failed: ${advisorError.message}`)
          }

          const tuitionDisplay = institutionTuition
            ? `$${institutionTuition.inStateTuition?.toLocaleString()}/yr`
            : 'N/A'

          console.log(`    ✓ ${program.programName} (${degreeType}) - ${tuitionDisplay}`)
          totalPrograms++

        } catch (error: any) {
          console.error(`    ❌ Error importing program:`, error.message)
          totalErrors++
        }
      }
    }

    console.log(`\n${'='.repeat(60)}`)
    console.log(`✅ Import complete!`)
    console.log(`   Created ${totalSchools} new schools`)
    console.log(`   Imported ${totalPrograms} programs from ${institutions.length} universities`)
    console.log(`   Total institutions processed: ${institutions.length}`)
    if (totalErrors > 0) {
      console.error(`⚠️  ${totalErrors} error(s) occurred during import`)
      process.exit(1)
    }

  } catch (error) {
    console.error('\n❌ Import failed:', error)
    throw error
  }
}
