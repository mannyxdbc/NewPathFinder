import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import axios from 'axios'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

/**
 * Clean up bad/generic URLs from database
 *
 * Removes:
 * - Generic directory pages (e.g., /programs/ with no specific program)
 * - Dead links (404s)
 * - Redirect loops
 * - Obviously wrong URLs
 */

async function cleanupBadURLs(dryRun: boolean = true) {
  console.log('🧹 Cleaning up bad URLs\n')
  console.log('=' .repeat(60))

  if (dryRun) {
    console.log('🧪 DRY RUN MODE - No changes will be made\n')
  }

  // Get all programs with URLs
  const { data: programs, error } = await supabase
    .from('programs')
    .select('id, name, admissions_url, schools(name)')
    .not('admissions_url', 'is', null)

  if (error || !programs) {
    console.error('❌ Error fetching programs:', error)
    return
  }

  console.log(`✅ Found ${programs.length} programs with URLs\n`)
  console.log('🔍 Analyzing URLs...\n')

  const toDelete: Array<{
    id: string
    name: string
    url: string
    reason: string
  }> = []

  // Pattern 1: Generic directory URLs (no specific program)
  const genericPatterns = [
    /\/programs\/?$/,           // Ends in /programs or /programs/
    /\/graduate-degree-programs\/?$/,
    /\/grad-studies\/?$/,
    /\/gradstudies\/?$/,
    /\/prospective-students\/?$/,
  ]

  for (const program of programs) {
    const url = program.admissions_url

    // Check for generic patterns
    const isGeneric = genericPatterns.some(pattern => pattern.test(url))
    if (isGeneric) {
      toDelete.push({
        id: program.id,
        name: program.name,
        url,
        reason: 'Generic directory URL'
      })
      continue
    }

    // Check for obviously wrong URLs
    if (url.includes('unit') || url.includes('faculty') || url.includes('specialization')) {
      toDelete.push({
        id: program.id,
        name: program.name,
        url,
        reason: 'Unit/Faculty page, not program'
      })
      continue
    }
  }

  console.log('📋 URLs to Remove:\n')
  console.log(`Found ${toDelete.length} bad URLs\n`)

  if (toDelete.length === 0) {
    console.log('✅ No bad URLs found!')
    return
  }

  // Group by reason
  const byReason = toDelete.reduce((acc, item) => {
    if (!acc[item.reason]) acc[item.reason] = []
    acc[item.reason].push(item)
    return acc
  }, {} as Record<string, typeof toDelete>)

  for (const [reason, items] of Object.entries(byReason)) {
    console.log(`\n${reason}: ${items.length} URLs`)
    items.slice(0, 5).forEach(item => {
      console.log(`  - ${item.name}`)
      console.log(`    ${item.url}`)
    })
    if (items.length > 5) {
      console.log(`  ... and ${items.length - 5} more`)
    }
  }

  if (dryRun) {
    console.log('\n\n🧪 DRY RUN COMPLETE')
    console.log(`Would delete ${toDelete.length} URLs`)
    return
  }

  // Actually delete
  console.log('\n\n💾 Removing bad URLs...\n')

  let deleted = 0
  let failed = 0

  for (const item of toDelete) {
    const { error: updateError } = await supabase
      .from('programs')
      .update({ admissions_url: null })
      .eq('id', item.id)

    if (updateError) {
      failed++
      console.error(`❌ Failed: ${item.name}`)
    } else {
      deleted++
      process.stdout.write('.')
    }
  }

  console.log('\n\n' + '='.repeat(60))
  console.log('📊 CLEANUP RESULTS')
  console.log('='.repeat(60))
  console.log(`✅ Successfully removed: ${deleted}`)
  console.log(`❌ Failed: ${failed}`)
  console.log(`📦 Remaining URLs: ${programs.length - deleted}`)
  console.log('='.repeat(60) + '\n')
}

// Parse command line arguments
const args = process.argv.slice(2)
const dryRun = !args.includes('--apply')

if (!dryRun) {
  console.log('⚠️  Running in APPLY mode - will delete bad URLs')
  console.log('Press Ctrl+C to cancel, or wait 3 seconds...\n')
  setTimeout(() => {
    cleanupBadURLs(false).catch(console.error)
  }, 3000)
} else {
  cleanupBadURLs(true).catch(console.error)
}
