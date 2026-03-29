#!/usr/bin/env tsx

import { createClient } from '@supabase/supabase-js'
import { SCHOOL_WEBSITES } from '../lib/utils/school-websites'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

// Additional sub-school URLs not in the shared module
const EXTENDED_SCHOOL_WEBSITES: Record<string, string> = {
  ...SCHOOL_WEBSITES,
  'University of British Columbia - Sauder School of Business': 'https://www.sauder.ubc.ca',
  'University of Alberta - Alberta School of Business': 'https://www.ualberta.ca/business',
  'University of Toronto - Rotman School of Management': 'https://www.rotman.utoronto.ca',
  'Western University - Ivey Business School': 'https://www.ivey.uwo.ca',
  "Queen's University - Smith School of Business": 'https://smith.queensu.ca',
  'York University - Schulich School of Business': 'https://schulich.yorku.ca',
  'McGill University - Desautels Faculty of Management': 'https://www.mcgill.ca/desautels',
  'Stanford Graduate School of Business': 'https://www.gsb.stanford.edu',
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
    .select('id, name, website')

  if (schoolsError || !schools) {
    console.error('❌ Error fetching schools:', schoolsError)
    return
  }

  console.log(`✅ Found ${schools.length} schools\n`)

  const updates: Array<{
    schoolId: string
    schoolName: string
    websiteUrl: string
    currentWebsite: string | null
  }> = []

  for (const school of schools) {
    const websiteUrl = EXTENDED_SCHOOL_WEBSITES[school.name]

    if (!websiteUrl) {
      console.log(`⚠️  No URL mapping for: ${school.name}`)
      continue
    }

    updates.push({
      schoolId: school.id,
      schoolName: school.name,
      websiteUrl,
      currentWebsite: (school as any).website ?? null,
    })
  }

  console.log(`\n📊 Found ${updates.length} schools to update\n`)
  console.log('Preview of updates:\n')

  updates.slice(0, 10).forEach((update, i) => {
    const changed = update.currentWebsite !== update.websiteUrl ? ' (CHANGE)' : ' (same)'
    console.log(`${i + 1}. ${update.schoolName}`)
    console.log(`   Current: ${update.currentWebsite ?? 'null'}`)
    console.log(`   New:     ${update.websiteUrl}${changed}\n`)
  })

  if (updates.length > 10) {
    console.log(`   ... and ${updates.length - 10} more schools\n`)
  }

  if (dryRun) {
    console.log('🧪 DRY RUN COMPLETE - No changes made')
    console.log(`Would update schools.website for ${updates.length} schools`)
    return
  }

  // Apply updates to schools.website
  console.log('💾 Applying updates to schools.website...\n')

  let updated = 0
  let failed = 0

  for (const update of updates) {
    const { error: updateError } = await supabase
      .from('schools')
      .update({ website: update.websiteUrl })
      .eq('id', update.schoolId)

    if (updateError) {
      console.error(`❌ Failed: ${update.schoolName}`)
      console.error(`   Error: ${updateError.message}`)
      failed++
    } else {
      updated++
      process.stdout.write('.')
    }
  }

  console.log('\n\n' + '='.repeat(60))
  console.log('📊 UPDATE RESULTS')
  console.log('='.repeat(60))
  console.log(`✅ Schools updated: ${updated}`)
  console.log(`❌ Schools failed: ${failed}`)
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
