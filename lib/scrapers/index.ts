import { ProgramData } from './base-scraper'
import { createClient } from '@/lib/supabase/client'
import { programSlug, schoolSlug } from '@/lib/utils/slugify'

export async function runAllScrapers(): Promise<ProgramData[]> {
  // No active scrapers — add them here as they are built and validated
  return []
}

export async function importProgramsToDatabase(programs: ProgramData[]) {
  if (programs.length === 0) return

  const supabase = createClient()
  let imported = 0
  let skipped = 0
  let failed = 0

  for (const program of programs) {
    try {
      // 1. Create or get school
      let { data: school } = await supabase
        .from('schools')
        .select('id')
        .eq('name', program.schoolName)
        .single()

      if (!school) {
        const { data: newSchool } = await supabase
          .from('schools')
          .insert({
            name: program.schoolName,
            slug: schoolSlug(program.schoolName),
            country: 'CA'
          })
          .select()
          .single()

        school = newSchool
      }

      if (!school) {
        console.error(`✗ Could not create/find school: ${program.schoolName}`)
        failed++
        continue
      }

      // 2. Get program level (graduate)
      const { data: level } = await supabase
        .from('program_levels')
        .select('id')
        .eq('name', 'graduate')
        .single()

      if (!level) {
        console.error(`✗ Program level 'graduate' not found in database`)
        failed++
        continue
      }

      const slug = programSlug(program.programName, program.degreeType)

      // 3. Skip if program already exists
      const { data: existing } = await supabase
        .from('programs')
        .select('id')
        .eq('slug', slug)
        .single()

      if (existing) {
        skipped++
        continue
      }

      // 4. Create program
      const { data: newProgram } = await supabase
        .from('programs')
        .insert({
          school_id: school.id,
          level_id: level.id,
          name: program.programName,
          slug,
          description: program.description,
          degree_type: program.degreeType,
          format: program.format,
          duration_months: program.durationMonths,
          admissions_url: program.admissionsUrl,
          data_source: 'scraped',
          is_published: true
        })
        .select()
        .single()

      if (!newProgram) {
        console.error(`✗ Failed to insert program: ${program.programName}`)
        failed++
        continue
      }

      // 5. Add tuition if available
      if (program.tuition) {
        await supabase.from('tuition').insert({
          program_id: newProgram.id,
          total_tuition: program.tuition,
          currency: program.currency || 'CAD'
        })
      }

      // 6. Add admission requirements if available
      if (program.gpaMin || program.gmatAverage) {
        await supabase.from('admission_requirements').insert({
          program_id: newProgram.id,
          gpa_minimum: program.gpaMin,
          gmat_average: program.gmatAverage
        })
      }

      imported++
    } catch (error: any) {
      console.error(`✗ Failed to import ${program.programName}: ${error.message}`)
      failed++
    }
  }

  console.log(`\n📊 Import Summary:`)
  console.log(`  ✓ Imported: ${imported}`)
  console.log(`  • Skipped (existing): ${skipped}`)
  console.log(`  ✗ Failed: ${failed}`)
  console.log(`  Total processed: ${programs.length}`)
}
