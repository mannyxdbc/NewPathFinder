#!/usr/bin/env tsx

/**
 * import-advisor-data.ts
 *
 * Populates the program_advisors table with graduate admissions office
 * contact data for each school's published programs.
 *
 * Usage:
 *   npx tsx scripts/import-advisor-data.ts            # dry-run (default)
 *   npx tsx scripts/import-advisor-data.ts --apply     # actually write to DB
 */

import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

// ---------------------------------------------------------------------------
// Curated graduate admissions office contacts per school.
// These are publicly listed on each university's graduate studies website.
// ---------------------------------------------------------------------------

interface AdvisorContact {
  name: string
  title: string
  email: string
  phone?: string
  office_hours?: string
}

const SCHOOL_ADVISORS: Record<string, AdvisorContact> = {
  // ==========================================================================
  // Canadian Universities - British Columbia
  // ==========================================================================
  'University of British Columbia': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'graduate.admissions@ubc.ca',
    phone: '+1-604-822-2848',
    office_hours: 'Mon-Fri 9am-4pm PT',
  },
  'Simon Fraser University': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'grad-admissions@sfu.ca',
    phone: '+1-778-782-3042',
    office_hours: 'Mon-Fri 8:30am-4:30pm PT',
  },
  'University of Victoria': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'gradask@uvic.ca',
    phone: '+1-250-721-7236',
    office_hours: 'Mon-Fri 8:30am-4:30pm PT',
  },
  'University of Northern British Columbia': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'grad-programs@unbc.ca',
    phone: '+1-250-960-5555',
    office_hours: 'Mon-Fri 8:30am-4:30pm PT',
  },
  'Thompson Rivers University': {
    name: 'Graduate Studies Office',
    title: 'Admissions Office',
    email: 'graduate@tru.ca',
    phone: '+1-250-828-5000',
    office_hours: 'Mon-Fri 8:30am-4:30pm PT',
  },
  'British Columbia Institute of Technology': {
    name: 'Student Information and Enrolment',
    title: 'Admissions Office',
    email: 'admissions@bcit.ca',
    phone: '+1-604-434-5734',
    office_hours: 'Mon-Fri 8am-4pm PT',
  },

  // ==========================================================================
  // Canadian Universities - Alberta
  // ==========================================================================
  'University of Alberta': {
    name: 'Faculty of Graduate Studies and Research',
    title: 'Admissions Office',
    email: 'grad.admissions@ualberta.ca',
    phone: '+1-780-492-3499',
    office_hours: 'Mon-Fri 8am-4pm MT',
  },
  'University of Calgary': {
    name: 'Faculty of Graduate Studies',
    title: 'Admissions Office',
    email: 'grad.admissions@ucalgary.ca',
    phone: '+1-403-220-4938',
    office_hours: 'Mon-Fri 8am-4:30pm MT',
  },
  'University of Lethbridge': {
    name: 'School of Graduate Studies',
    title: 'Admissions Office',
    email: 'sgs@uleth.ca',
    phone: '+1-403-329-2481',
    office_hours: 'Mon-Fri 8:30am-4:30pm MT',
  },
  'Athabasca University': {
    name: 'Faculty of Graduate Studies',
    title: 'Admissions Office',
    email: 'fgs@athabascau.ca',
    phone: '+1-866-890-4637',
    office_hours: 'Mon-Fri 8:30am-4:30pm MT',
  },

  // ==========================================================================
  // Canadian Universities - Saskatchewan & Manitoba
  // ==========================================================================
  'University of Saskatchewan': {
    name: 'College of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'grad.admissions@usask.ca',
    phone: '+1-306-966-5751',
    office_hours: 'Mon-Fri 8:30am-4:30pm CT',
  },
  'University of Regina': {
    name: 'Faculty of Graduate Studies and Research',
    title: 'Admissions Office',
    email: 'grad.studies@uregina.ca',
    phone: '+1-306-585-4161',
    office_hours: 'Mon-Fri 8:30am-4:30pm CT',
  },
  'University of Manitoba': {
    name: 'Faculty of Graduate Studies',
    title: 'Admissions Office',
    email: 'graduate_studies@umanitoba.ca',
    phone: '+1-204-474-9377',
    office_hours: 'Mon-Fri 8:30am-4:30pm CT',
  },
  'University of Winnipeg': {
    name: 'Graduate Studies Office',
    title: 'Admissions Office',
    email: 'gradstudies@uwinnipeg.ca',
    phone: '+1-204-786-9309',
    office_hours: 'Mon-Fri 8:30am-4:30pm CT',
  },

  // ==========================================================================
  // Canadian Universities - Ontario
  // ==========================================================================
  'University of Toronto': {
    name: 'School of Graduate Studies',
    title: 'Admissions Office',
    email: 'admissions@sgs.utoronto.ca',
    phone: '+1-416-978-6614',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'University of Waterloo': {
    name: 'Graduate Studies and Postdoctoral Affairs',
    title: 'Admissions Office',
    email: 'gsoffice@uwaterloo.ca',
    phone: '+1-519-888-4567',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'Western University': {
    name: 'School of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'grad-admissions@uwo.ca',
    phone: '+1-519-661-2111',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  "Queen's University": {
    name: 'School of Graduate Studies and Postdoctoral Affairs',
    title: 'Admissions Office',
    email: 'sgsadmit@queensu.ca',
    phone: '+1-613-533-6100',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'McMaster University': {
    name: 'School of Graduate Studies',
    title: 'Admissions Office',
    email: 'sgs@mcmaster.ca',
    phone: '+1-905-525-9140',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'University of Ottawa': {
    name: 'Faculty of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'gradesc@uottawa.ca',
    phone: '+1-613-562-5742',
    office_hours: 'Mon-Fri 9am-4:30pm ET',
  },
  'Carleton University': {
    name: 'Faculty of Graduate and Postdoctoral Affairs',
    title: 'Admissions Office',
    email: 'graduate_studies@carleton.ca',
    phone: '+1-613-520-2525',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'York University': {
    name: 'Faculty of Graduate Studies',
    title: 'Admissions Office',
    email: 'gradstudies@yorku.ca',
    phone: '+1-416-736-5521',
    office_hours: 'Mon-Fri 9am-4:30pm ET',
  },
  'Toronto Metropolitan University': {
    name: 'Yeates School of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'graduate@torontomu.ca',
    phone: '+1-416-979-5150',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'Ryerson University': {
    name: 'Yeates School of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'graduate@torontomu.ca',
    phone: '+1-416-979-5150',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'Ryerson University (Toronto Metropolitan University)': {
    name: 'Yeates School of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'graduate@torontomu.ca',
    phone: '+1-416-979-5150',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'University of Guelph': {
    name: 'Office of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'gradinfo@uoguelph.ca',
    phone: '+1-519-824-4120',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'Brock University': {
    name: 'Faculty of Graduate Studies',
    title: 'Admissions Office',
    email: 'gradstudies@brocku.ca',
    phone: '+1-905-688-5550',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'University of Windsor': {
    name: 'Faculty of Graduate Studies',
    title: 'Admissions Office',
    email: 'gradinfo@uwindsor.ca',
    phone: '+1-519-253-3000',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'Wilfrid Laurier University': {
    name: 'Faculty of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'gradstudies@wlu.ca',
    phone: '+1-519-884-0710',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'Ontario Tech University': {
    name: 'School of Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'gradstudies@ontariotechu.ca',
    phone: '+1-905-721-8668',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'Trent University': {
    name: 'Graduate Studies Office',
    title: 'Admissions Office',
    email: 'gradstudies@trentu.ca',
    phone: '+1-705-748-1011',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'Lakehead University': {
    name: 'Office of Graduate Studies',
    title: 'Admissions Office',
    email: 'graduate.studies@lakeheadu.ca',
    phone: '+1-807-343-8110',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },

  // ==========================================================================
  // Canadian Universities - Quebec
  // ==========================================================================
  'McGill University': {
    name: 'Graduate and Postdoctoral Studies',
    title: 'Admissions Office',
    email: 'graduate.admissions@mcgill.ca',
    phone: '+1-514-398-3990',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'Concordia University': {
    name: 'School of Graduate Studies',
    title: 'Admissions Office',
    email: 'gradapplications@concordia.ca',
    phone: '+1-514-848-2424',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'Université de Montréal': {
    name: "Faculté des études supérieures et postdoctorales",
    title: 'Admissions Office',
    email: 'fesp-admission@umontreal.ca',
    phone: '+1-514-343-6111',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'Université Laval': {
    name: "Faculté des études supérieures et postdoctorales",
    title: 'Admissions Office',
    email: 'fesp@fesp.ulaval.ca',
    phone: '+1-418-656-2131',
    office_hours: 'Mon-Fri 8:30am-5pm ET',
  },
  'Université de Sherbrooke': {
    name: "Faculté des études supérieures",
    title: 'Admissions Office',
    email: 'etudes.superieures@usherbrooke.ca',
    phone: '+1-819-821-7400',
    office_hours: 'Mon-Fri 8:30am-5pm ET',
  },
  'HEC Montréal': {
    name: 'Graduate Programs Admissions',
    title: 'Admissions Office',
    email: 'admission@hec.ca',
    phone: '+1-514-340-6000',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },

  // ==========================================================================
  // Canadian Universities - Atlantic
  // ==========================================================================
  'Dalhousie University': {
    name: 'Faculty of Graduate Studies',
    title: 'Admissions Office',
    email: 'grad@dal.ca',
    phone: '+1-902-494-2485',
    office_hours: 'Mon-Fri 8:30am-4:30pm AT',
  },
  "Saint Mary's University": {
    name: 'Faculty of Graduate Studies and Research',
    title: 'Admissions Office',
    email: 'gradstudies@smu.ca',
    phone: '+1-902-420-5728',
    office_hours: 'Mon-Fri 8:30am-4:30pm AT',
  },
  'University of New Brunswick': {
    name: 'School of Graduate Studies',
    title: 'Admissions Office',
    email: 'gradschl@unb.ca',
    phone: '+1-506-453-4864',
    office_hours: 'Mon-Fri 8:30am-4:30pm AT',
  },
  'Memorial University of Newfoundland': {
    name: 'School of Graduate Studies',
    title: 'Admissions Office',
    email: 'sgs@mun.ca',
    phone: '+1-709-864-2445',
    office_hours: 'Mon-Fri 8:30am-4:30pm NT',
  },
  'University of Prince Edward Island': {
    name: 'Graduate Studies Office',
    title: 'Admissions Office',
    email: 'gradstudies@upei.ca',
    phone: '+1-902-566-0949',
    office_hours: 'Mon-Fri 8:30am-4:30pm AT',
  },

  // ==========================================================================
  // US Universities
  // ==========================================================================
  'Harvard University': {
    name: 'Graduate School of Arts and Sciences',
    title: 'Admissions Office',
    email: 'admiss@fas.harvard.edu',
    phone: '+1-617-495-5315',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'Stanford University': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'gradadmissions@stanford.edu',
    phone: '+1-650-723-4291',
    office_hours: 'Mon-Fri 9am-5pm PT',
  },
  'Massachusetts Institute of Technology': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'grad-admissions@mit.edu',
    phone: '+1-617-253-4860',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'Yale University': {
    name: 'Graduate School of Arts and Sciences',
    title: 'Admissions Office',
    email: 'graduate.admissions@yale.edu',
    phone: '+1-203-432-2771',
    office_hours: 'Mon-Fri 8:30am-5pm ET',
  },
  'Princeton University': {
    name: 'Graduate Admission Office',
    title: 'Admissions Office',
    email: 'gradadm@princeton.edu',
    phone: '+1-609-258-3034',
    office_hours: 'Mon-Fri 8:45am-5pm ET',
  },
  'Columbia University': {
    name: 'Graduate School of Arts and Sciences',
    title: 'Admissions Office',
    email: 'gsas-admissions@columbia.edu',
    phone: '+1-212-854-6729',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'University of Pennsylvania': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'gradadm@upenn.edu',
    phone: '+1-215-898-4975',
    office_hours: 'Mon-Fri 9am-5pm ET',
  },
  'Cornell University': {
    name: 'Graduate School Admissions',
    title: 'Admissions Office',
    email: 'gradschool@cornell.edu',
    phone: '+1-607-255-5820',
    office_hours: 'Mon-Fri 8:30am-4:30pm ET',
  },
  'University of California-Berkeley': {
    name: 'Graduate Division Admissions',
    title: 'Admissions Office',
    email: 'gradadm@berkeley.edu',
    phone: '+1-510-642-5472',
    office_hours: 'Mon-Fri 9am-12pm, 1pm-4pm PT',
  },
  'University of California-Los Angeles': {
    name: 'Graduate Division Admissions',
    title: 'Admissions Office',
    email: 'gradadm@gdnet.ucla.edu',
    phone: '+1-310-825-3819',
    office_hours: 'Mon-Fri 9am-12pm, 1pm-4pm PT',
  },
  'University of Michigan-Ann Arbor': {
    name: 'Rackham Graduate School',
    title: 'Admissions Office',
    email: 'rackadmis@umich.edu',
    phone: '+1-734-764-8129',
    office_hours: 'Mon-Fri 8am-5pm ET',
  },
  'University of Illinois Urbana-Champaign': {
    name: 'Graduate College Admissions',
    title: 'Admissions Office',
    email: 'grad@illinois.edu',
    phone: '+1-217-333-0035',
    office_hours: 'Mon-Fri 8:30am-5pm CT',
  },
  'Georgia Institute of Technology': {
    name: 'Graduate Studies Office',
    title: 'Admissions Office',
    email: 'grad.ask@gatech.edu',
    phone: '+1-404-894-1610',
    office_hours: 'Mon-Fri 8am-5pm ET',
  },
  'University of Washington-Seattle Campus': {
    name: 'Graduate School Admissions',
    title: 'Admissions Office',
    email: 'gradinfo@uw.edu',
    phone: '+1-206-543-5900',
    office_hours: 'Mon-Fri 8am-5pm PT',
  },
  'University of Texas at Austin': {
    name: 'Graduate School Admissions',
    title: 'Admissions Office',
    email: 'gradinfo@austin.utexas.edu',
    phone: '+1-512-471-4511',
    office_hours: 'Mon-Fri 8am-5pm CT',
  },
  'University of Chicago': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'gradadmissions@uchicago.edu',
    phone: '+1-773-702-1234',
    office_hours: 'Mon-Fri 9am-5pm CT',
  },
  'Northwestern University': {
    name: 'The Graduate School Admissions',
    title: 'Admissions Office',
    email: 'grad-admission@northwestern.edu',
    phone: '+1-847-491-5279',
    office_hours: 'Mon-Fri 8:30am-5pm CT',
  },
  'Duke University': {
    name: 'Graduate School Admissions',
    title: 'Admissions Office',
    email: 'grad-admissions@duke.edu',
    phone: '+1-919-681-3257',
    office_hours: 'Mon-Fri 8am-5pm ET',
  },
  'Carnegie Mellon University': {
    name: 'Graduate Admissions Office',
    title: 'Admissions Office',
    email: 'gradadmissions@cmu.edu',
    phone: '+1-412-268-2000',
    office_hours: 'Mon-Fri 8:30am-5pm ET',
  },
}

// ---------------------------------------------------------------------------
// Main import logic
// ---------------------------------------------------------------------------

async function importAdvisorData(dryRun: boolean = true) {
  console.log('Importing Advisor Data for Published Programs\n')
  console.log('='.repeat(60))

  if (dryRun) {
    console.log('[DRY RUN] No changes will be made\n')
  }

  // Fetch all schools
  const { data: schools, error: schoolsError } = await supabase
    .from('schools')
    .select('id, name')

  if (schoolsError || !schools) {
    console.error('Error fetching schools:', schoolsError?.message)
    return
  }

  console.log(`Found ${schools.length} schools in database\n`)

  let totalInserted = 0
  let totalSkipped = 0
  let totalSchoolsMatched = 0
  let totalSchoolsNotMatched = 0
  const errors: string[] = []

  for (const [schoolName, advisor] of Object.entries(SCHOOL_ADVISORS)) {
    // Find the school by name
    const school = schools.find(
      (s) => s.name.toLowerCase() === schoolName.toLowerCase()
    )

    if (!school) {
      totalSchoolsNotMatched++
      continue
    }

    totalSchoolsMatched++

    // Find all published programs for this school
    const { data: programs, error: programsError } = await supabase
      .from('programs')
      .select('id, name')
      .eq('school_id', school.id)
      .eq('is_published', true)

    if (programsError || !programs) {
      errors.push(`Error fetching programs for ${schoolName}: ${programsError?.message}`)
      continue
    }

    if (programs.length === 0) {
      console.log(`  ${schoolName}: no published programs, skipping`)
      continue
    }

    console.log(`  ${schoolName}: ${programs.length} published programs`)

    for (const program of programs) {
      // Check if an admissions_office advisor with an email already exists
      const { data: existing, error: existingError } = await supabase
        .from('program_advisors')
        .select('id, email')
        .eq('program_id', program.id)
        .eq('role_type', 'admissions_office')

      if (existingError) {
        errors.push(
          `Error checking existing advisor for "${program.name}" at ${schoolName}: ${existingError.message}`
        )
        continue
      }

      const hasAdvisorWithEmail = existing?.some((a) => a.email && a.email.trim() !== '')

      if (hasAdvisorWithEmail) {
        totalSkipped++
        continue
      }

      if (dryRun) {
        totalInserted++
        continue
      }

      // Insert the advisor record
      const { error: insertError } = await supabase
        .from('program_advisors')
        .insert({
          program_id: program.id,
          name: advisor.name,
          title: advisor.title,
          role_type: 'admissions_office',
          email: advisor.email,
          phone: advisor.phone ?? null,
          office_hours: advisor.office_hours ?? null,
          response_time_days: 3,
        })

      if (insertError) {
        errors.push(
          `Error inserting advisor for "${program.name}" at ${schoolName}: ${insertError.message}`
        )
      } else {
        totalInserted++
      }
    }
  }

  // Print summary
  console.log('\n' + '='.repeat(60))
  console.log('SUMMARY')
  console.log('='.repeat(60))
  console.log(`Schools matched in DB:      ${totalSchoolsMatched}`)
  console.log(`Schools not found in DB:    ${totalSchoolsNotMatched}`)
  console.log(
    `Advisor records ${dryRun ? 'to insert' : 'inserted'}:  ${totalInserted}`
  )
  console.log(`Programs skipped (exists):  ${totalSkipped}`)

  if (errors.length > 0) {
    console.log(`\nErrors (${errors.length}):`)
    errors.forEach((e) => console.log(`  - ${e}`))
  }

  if (dryRun) {
    console.log('\n[DRY RUN] No changes were made. Run with --apply to write data.')
  }

  console.log('='.repeat(60) + '\n')
}

// ---------------------------------------------------------------------------
// CLI entrypoint
// ---------------------------------------------------------------------------

const args = process.argv.slice(2)
const dryRun = !args.includes('--apply')

if (!dryRun) {
  console.log('Running in APPLY mode - will insert advisor records')
  console.log('Press Ctrl+C to cancel, or wait 3 seconds...\n')
  setTimeout(() => {
    importAdvisorData(false).catch(console.error)
  }, 3000)
} else {
  importAdvisorData(true).catch(console.error)
}
