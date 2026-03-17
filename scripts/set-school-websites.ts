#!/usr/bin/env tsx

import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

/**
 * School Website Mapping
 * Official university homepage URLs
 */
const SCHOOL_WEBSITES: Record<string, string> = {
  // Canadian Universities - British Columbia
  'University of British Columbia': 'https://www.ubc.ca',
  'University of British Columbia - Sauder School of Business': 'https://www.sauder.ubc.ca',
  'Simon Fraser University': 'https://www.sfu.ca',
  'University of Victoria': 'https://www.uvic.ca',
  'University of Northern British Columbia': 'https://www.unbc.ca',
  'Thompson Rivers University': 'https://www.tru.ca',

  // Canadian Universities - Alberta
  'University of Alberta': 'https://www.ualberta.ca',
  'University of Alberta - Alberta School of Business': 'https://www.ualberta.ca/business',
  'University of Calgary': 'https://www.ucalgary.ca',
  'University of Lethbridge': 'https://www.ulethbridge.ca',
  'Athabasca University': 'https://www.athabascau.ca',

  // Canadian Universities - Saskatchewan
  'University of Saskatchewan': 'https://www.usask.ca',
  'University of Regina': 'https://www.uregina.ca',

  // Canadian Universities - Manitoba
  'University of Manitoba': 'https://umanitoba.ca',
  'University of Winnipeg': 'https://www.uwinnipeg.ca',
  'Brandon University': 'https://www.brandonu.ca',

  // Canadian Universities - Ontario
  'University of Toronto': 'https://www.utoronto.ca',
  'University of Toronto - Rotman School of Management': 'https://www.rotman.utoronto.ca',
  'University of Waterloo': 'https://uwaterloo.ca',
  'Western University': 'https://www.uwo.ca',
  'Western University - Ivey Business School': 'https://www.ivey.uwo.ca',
  "Queen's University": 'https://www.queensu.ca',
  "Queen's University - Smith School of Business": 'https://smith.queensu.ca',
  'McMaster University': 'https://www.mcmaster.ca',
  'University of Ottawa': 'https://www.uottawa.ca',
  'Carleton University': 'https://carleton.ca',
  'York University': 'https://www.yorku.ca',
  'York University - Schulich School of Business': 'https://schulich.yorku.ca',
  'Ryerson University': 'https://www.torontomu.ca',
  'Ryerson University (Toronto Metropolitan University)': 'https://www.torontomu.ca',
  'Toronto Metropolitan University': 'https://www.torontomu.ca',
  'University of Guelph': 'https://www.uoguelph.ca',
  'Brock University': 'https://brocku.ca',
  'University of Windsor': 'https://www.uwindsor.ca',
  'Wilfrid Laurier University': 'https://wlu.ca',
  'Trent University': 'https://www.trentu.ca',
  'Lakehead University': 'https://www.lakeheadu.ca',
  'Laurentian University': 'https://laurentian.ca',
  'Nipissing University': 'https://www.nipissingu.ca',
  'Ontario Tech University': 'https://ontariotechu.ca',
  'George Brown College': 'https://www.georgebrown.ca',
  'Seneca College': 'https://www.senecacollege.ca',

  // Canadian Universities - Quebec
  'McGill University': 'https://www.mcgill.ca',
  'McGill University - Desautels Faculty of Management': 'https://www.mcgill.ca/desautels',
  'Concordia University': 'https://www.concordia.ca',
  'Université de Montréal': 'https://www.umontreal.ca',
  'Université Laval': 'https://www.ulaval.ca',
  'Université de Sherbrooke': 'https://www.usherbrooke.ca',
  'HEC Montréal': 'https://www.hec.ca',

  // Canadian Universities - Atlantic
  'Dalhousie University': 'https://www.dal.ca',
  'Saint Mary\'s University': 'https://www.smu.ca',
  'Acadia University': 'https://www.acadiau.ca',
  'Cape Breton University': 'https://www.cbu.ca',
  'University of New Brunswick': 'https://www.unb.ca',
  'Mount Allison University': 'https://www.mta.ca',
  'St. Thomas University': 'https://www.stu.ca',
  'Memorial University of Newfoundland': 'https://www.mun.ca',
  'University of Prince Edward Island': 'https://www.upei.ca',

  // US Universities - Ivy League
  'Harvard University': 'https://www.harvard.edu',
  'Yale University': 'https://www.yale.edu',
  'Princeton University': 'https://www.princeton.edu',
  'Columbia University': 'https://www.columbia.edu',
  'University of Pennsylvania': 'https://www.upenn.edu',
  'Cornell University': 'https://www.cornell.edu',

  // US Universities - Other Top Schools
  'Stanford University': 'https://www.stanford.edu',
  'Stanford Graduate School of Business': 'https://www.gsb.stanford.edu',
  'Massachusetts Institute of Technology': 'https://www.mit.edu',
  'Carnegie Mellon University': 'https://www.cmu.edu',
  'Duke University': 'https://duke.edu',
  'Northwestern University': 'https://www.northwestern.edu',
  'University of Chicago': 'https://www.uchicago.edu',

  // US Universities - Public Universities
  'University of California-Berkeley': 'https://www.berkeley.edu',
  'University of California-Los Angeles': 'https://www.ucla.edu',
  'University of Michigan-Ann Arbor': 'https://umich.edu',
  'University of Washington-Seattle Campus': 'https://www.washington.edu',
  'University of Texas at Austin': 'https://www.utexas.edu',
  'University of Illinois Urbana-Champaign': 'https://illinois.edu',
  'Georgia Institute of Technology': 'https://www.gatech.edu',
}

async function setSchoolWebsites(dryRun: boolean = true) {
  console.log('🌐 Setting School Website URLs for All Programs\n')
  console.log('='.repeat(60))

  if (dryRun) {
    console.log('🧪 DRY RUN MODE - No changes will be made\n')
  }

  // Get all schools
  const { data: schools, error: schoolsError } = await supabase
    .from('schools')
    .select('id, name')

  if (schoolsError || !schools) {
    console.error('❌ Error fetching schools:', schoolsError)
    return
  }

  console.log(`✅ Found ${schools.length} schools\n`)

  // Count programs per school
  const updates: Array<{
    schoolId: string
    schoolName: string
    websiteUrl: string
    programCount: number
  }> = []

  for (const school of schools) {
    const websiteUrl = SCHOOL_WEBSITES[school.name]

    if (!websiteUrl) {
      console.log(`⚠️  No URL mapping for: ${school.name}`)
      continue
    }

    // Count programs for this school
    const { count } = await supabase
      .from('programs')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', school.id)

    if (count && count > 0) {
      updates.push({
        schoolId: school.id,
        schoolName: school.name,
        websiteUrl,
        programCount: count
      })
    }
  }

  console.log(`\n📊 Found ${updates.length} schools with programs\n`)
  console.log('Preview of updates:\n')

  updates.slice(0, 10).forEach((update, i) => {
    console.log(`${i + 1}. ${update.schoolName}`)
    console.log(`   URL: ${update.websiteUrl}`)
    console.log(`   Programs: ${update.programCount}\n`)
  })

  if (updates.length > 10) {
    console.log(`   ... and ${updates.length - 10} more schools\n`)
  }

  const totalPrograms = updates.reduce((sum, u) => sum + u.programCount, 0)
  console.log(`📦 Total programs to update: ${totalPrograms}\n`)

  if (dryRun) {
    console.log('🧪 DRY RUN COMPLETE - No changes made')
    console.log(`Would update ${totalPrograms} programs across ${updates.length} schools`)
    return
  }

  // Apply updates
  console.log('💾 Applying updates...\n')

  let updated = 0
  let failed = 0

  for (const update of updates) {
    const { error: updateError, count } = await supabase
      .from('programs')
      .update({ admissions_url: update.websiteUrl })
      .eq('school_id', update.schoolId)
      .select('id')

    if (updateError) {
      console.error(`❌ Failed: ${update.schoolName}`)
      console.error(`   Error: ${updateError.message}`)
      failed++
    } else {
      updated += count || 0
      process.stdout.write('.')
    }
  }

  console.log('\n\n' + '='.repeat(60))
  console.log('📊 UPDATE RESULTS')
  console.log('='.repeat(60))
  console.log(`✅ Programs updated: ${updated}`)
  console.log(`❌ Schools failed: ${failed}`)
  console.log(`🏫 Schools updated: ${updates.length - failed}`)
  console.log('='.repeat(60) + '\n')
}

// Parse command line arguments
const args = process.argv.slice(2)
const dryRun = !args.includes('--apply')

if (!dryRun) {
  console.log('⚠️  Running in APPLY mode - will update all program URLs')
  console.log('Press Ctrl+C to cancel, or wait 3 seconds...\n')
  setTimeout(() => {
    setSchoolWebsites(false).catch(console.error)
  }, 3000)
} else {
  setSchoolWebsites(true).catch(console.error)
}
