#!/usr/bin/env tsx

import { createClient } from '@supabase/supabase-js'
import { BCUniversityScraper } from '../lib/scrapers/bc-universities'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

/**
 * SAFE URL UPDATE SCRIPT
 *
 * This script:
 * 1. Re-scrapes BC universities to get program URLs
 * 2. ONLY updates programs that don't have admissions_url
 * 3. Preserves all manually-added URLs (business schools, etc.)
 * 4. Provides dry-run mode to preview changes
 */

async function updateMissingURLs(dryRun: boolean = false) {
  console.log('🔄 Safe URL Update for BC Universities\n')
  console.log('=' .repeat(60))

  if (dryRun) {
    console.log('🧪 DRY RUN MODE - No changes will be made\n')
  }

  // Step 1: Scrape programs to get URLs
  console.log('\n📡 Scraping BC universities...\n')
  const scraper = new BCUniversityScraper()
  const scrapedPrograms = await scraper.scrapeAll()

  console.log(`\n✅ Scraped ${scrapedPrograms.length} programs with URLs\n`)
  console.log('=' .repeat(60))

  // Step 2: Get programs from database that DON'T have URLs
  console.log('\n🔍 Finding programs without URLs...\n')

  const { data: programsWithoutURLs, error } = await supabase
    .from('programs')
    .select('id, name, slug, schools!inner(name)')
    .in('schools.name', [
      'University of British Columbia',
      'Simon Fraser University',
      'University of Victoria',
      'British Columbia Institute of Technology',
      'Langara College',
      'Douglas College',
      'Capilano University'
    ])
    .is('admissions_url', null)

  if (error || !programsWithoutURLs) {
    console.error('❌ Error fetching programs:', error)
    return
  }

  console.log(`✅ Found ${programsWithoutURLs.length} BC programs without URLs\n`)

  if (programsWithoutURLs.length === 0) {
    console.log('🎉 All BC programs already have URLs!')
    return
  }

  // Step 3: Match scraped programs with database programs
  console.log('🔗 Matching scraped URLs with database programs...\n')

  const updates: Array<{ id: string, name: string, url: string }> = []

  for (const dbProgram of programsWithoutURLs) {
    // Try to find matching scraped program
    const match = scrapedPrograms.find(scraped => {
      const schoolMatch = scraped.university === (dbProgram.schools as unknown as { name: string } | null)?.name
      const nameMatch = fuzzyMatch(scraped.name, dbProgram.name)
      return schoolMatch && nameMatch
    })

    if (match && match.url) {
      updates.push({
        id: dbProgram.id,
        name: dbProgram.name,
        url: match.url
      })
    }
  }

  console.log(`📊 Matched ${updates.length}/${programsWithoutURLs.length} programs\n`)

  if (updates.length === 0) {
    console.log('⚠️  No matches found')
    return
  }

  // Step 4: Preview changes
  console.log('📋 URL Updates to be Applied:\n')
  updates.slice(0, 10).forEach((update, i) => {
    console.log(`${i + 1}. ${update.name}`)
    console.log(`   → ${update.url}\n`)
  })

  if (updates.length > 10) {
    console.log(`   ... and ${updates.length - 10} more\n`)
  }

  if (dryRun) {
    console.log('\n🧪 DRY RUN COMPLETE - No changes made')
    console.log(`Would have updated ${updates.length} programs`)
    return
  }

  // Step 5: Apply updates
  console.log('\n💾 Applying updates...\n')

  let updated = 0
  let failed = 0

  for (const update of updates) {
    const { error: updateError } = await supabase
      .from('programs')
      .update({ admissions_url: update.url })
      .eq('id', update.id)

    if (updateError) {
      console.error(`❌ Failed: ${update.name}`)
      failed++
    } else {
      updated++
      process.stdout.write('.')
    }
  }

  console.log('\n\n' + '='.repeat(60))
  console.log('📊 FINAL RESULTS')
  console.log('='.repeat(60))
  console.log(`✅ Successfully updated: ${updated}`)
  console.log(`❌ Failed: ${failed}`)
  console.log(`⏭️  Skipped (already have URLs): ${programsWithoutURLs.length - updates.length}`)
  console.log('='.repeat(60) + '\n')
}

function fuzzyMatch(name1: string, name2: string): boolean {
  const normalize = (s: string) => s.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  const n1 = normalize(name1)
  const n2 = normalize(name2)

  // Exact match
  if (n1 === n2) return true

  // Contains match
  if (n1.includes(n2) || n2.includes(n1)) return true

  // Word overlap
  const words1 = n1.split(' ').filter(w => w.length > 3)
  const words2 = n2.split(' ').filter(w => w.length > 3)

  const commonWords = words1.filter(w => words2.includes(w))

  // 60% word overlap
  return commonWords.length / Math.min(words1.length, words2.length) >= 0.6
}

// Parse command line arguments
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run') || args.includes('-d')

updateMissingURLs(dryRun).catch(console.error)
