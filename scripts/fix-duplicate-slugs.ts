#!/usr/bin/env tsx

import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

/**
 * Fix duplicate slugs by appending school name
 *
 * Example:
 * - computer-science (McGill) → computer-science-mcgill
 * - computer-science (UofT) → computer-science-uoft
 * - master-of-business-administration (Rotman) → master-of-business-administration-rotman
 */

function generateSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
}

function getSchoolAbbreviation(schoolName: string): string {
  // Remove common words
  const stopWords = ['university', 'of', 'the', 'and', 'for', 'in', 'at', 'to', 'school', 'business', 'college', 'institute']

  const words = schoolName
    .toLowerCase()
    .split(/\s+/)
    .filter(w => !stopWords.includes(w) && w.length > 0)

  // Try acronym first (e.g., "University of Toronto" → "uoft")
  if (words.length >= 2 && words.length <= 4) {
    const acronym = words.map(w => w[0]).join('')
    if (acronym.length >= 2 && acronym.length <= 6) {
      return acronym
    }
  }

  // Otherwise use first significant word
  return words[0] || 'school'
}

async function fixDuplicateSlugs(dryRun: boolean = true) {
  console.log('🔧 Fixing Duplicate Slugs\n')
  console.log('='.repeat(60))

  if (dryRun) {
    console.log('🧪 DRY RUN MODE - No changes will be made\n')
  }

  // Get all programs
  const { data: programs, error } = await supabase
    .from('programs')
    .select('id, name, slug, schools(name)')

  if (error || !programs) {
    console.error('❌ Error fetching programs:', error)
    return
  }

  console.log(`✅ Found ${programs.length} programs\n`)

  // Group by slug
  const slugGroups: Record<string, typeof programs> = {}
  programs.forEach(p => {
    if (!slugGroups[p.slug]) {
      slugGroups[p.slug] = []
    }
    slugGroups[p.slug].push(p)
  })

  // Find duplicates
  const duplicates = Object.entries(slugGroups).filter(([_, progs]) => progs.length > 1)

  console.log(`🔍 Found ${duplicates.length} duplicate slugs affecting ${duplicates.reduce((sum, [_, progs]) => sum + progs.length, 0)} programs\n`)

  if (duplicates.length === 0) {
    console.log('✅ No duplicates found!')
    return
  }

  // Fix duplicates
  const updates: Array<{
    id: string
    name: string
    oldSlug: string
    newSlug: string
    school: string
  }> = []

  for (const [slug, progs] of duplicates) {
    console.log(`\nFixing ${progs.length} programs with slug: "${slug}"`)

    progs.forEach((prog, index) => {
      const school = prog.schools as unknown as { name: string } | null
      // Keep first one as-is, modify the rest
      if (index > 0) {
        const schoolAbbr = getSchoolAbbreviation(school?.name || 'school')
        const newSlug = `${slug}-${schoolAbbr}`

        updates.push({
          id: prog.id,
          name: prog.name,
          oldSlug: slug,
          newSlug,
          school: school?.name || 'Unknown'
        })

        console.log(`  ${index}. ${prog.name} (${school?.name})`)
        console.log(`     → ${slug} → ${newSlug}`)
      } else {
        console.log(`  ${index}. ${prog.name} (${school?.name}) [KEEP AS-IS]`)
      }
    })
  }

  console.log('\n' + '='.repeat(60))
  console.log(`📊 Summary: ${updates.length} slugs to update`)
  console.log('='.repeat(60))

  if (dryRun) {
    console.log('\n🧪 DRY RUN COMPLETE')
    console.log(`Would update ${updates.length} program slugs`)
    return
  }

  // Apply updates
  console.log('\n💾 Applying updates...\n')

  let updated = 0
  let failed = 0

  for (const update of updates) {
    const { error: updateError } = await supabase
      .from('programs')
      .update({ slug: update.newSlug })
      .eq('id', update.id)

    if (updateError) {
      console.error(`❌ Failed: ${update.name}`)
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
  console.log(`✅ Successfully updated: ${updated}`)
  console.log(`❌ Failed: ${failed}`)
  console.log('='.repeat(60) + '\n')
}

// Parse command line arguments
const args = process.argv.slice(2)
const dryRun = !args.includes('--apply')

if (!dryRun) {
  console.log('⚠️  Running in APPLY mode - will update slugs')
  console.log('Press Ctrl+C to cancel, or wait 3 seconds...\n')
  setTimeout(() => {
    fixDuplicateSlugs(false).catch(console.error)
  }, 3000)
} else {
  fixDuplicateSlugs(true).catch(console.error)
}
