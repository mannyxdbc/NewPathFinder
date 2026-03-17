#!/usr/bin/env tsx

import { createClient } from '@supabase/supabase-js'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

/**
 * Test all program detail pages to find 404 errors
 *
 * A program page will 404 if:
 * 1. Program doesn't have a slug
 * 2. Program is_published is false/null
 * 3. Database query fails
 */

async function testProgramPages() {
  console.log('🔍 Testing Program Detail Pages\n')
  console.log('='.repeat(60))

  // Get ALL programs
  const { data: allPrograms, error } = await supabase
    .from('programs')
    .select('id, name, slug, is_published, schools(name)')

  if (error || !allPrograms) {
    console.error('❌ Error fetching programs:', error)
    return
  }

  console.log(`✅ Found ${allPrograms.length} total programs\n`)

  // Categorize programs
  const noSlug: typeof allPrograms = []
  const notPublished: typeof allPrograms = []
  const shouldWork: typeof allPrograms = []

  for (const program of allPrograms) {
    if (!program.slug || program.slug.trim() === '') {
      noSlug.push(program)
    } else if (!program.is_published) {
      notPublished.push(program)
    } else {
      shouldWork.push(program)
    }
  }

  console.log('📊 Program Status Breakdown:\n')
  console.log(`✅ Should work (has slug + published): ${shouldWork.length}`)
  console.log(`⚠️  No slug (will 404): ${noSlug.length}`)
  console.log(`⚠️  Not published (will 404): ${notPublished.length}`)
  console.log(`❌ Total 404s: ${noSlug.length + notPublished.length}\n`)

  console.log('='.repeat(60))

  // Show examples of 404s
  if (noSlug.length > 0) {
    console.log('\n⚠️  Programs WITHOUT SLUGS (will 404):\n')
    noSlug.slice(0, 10).forEach((p, i) => {
      console.log(`${i + 1}. ${p.name}`)
      console.log(`   School: ${(p.schools as unknown as { name: string } | null)?.name || 'Unknown'}`)
      console.log(`   ID: ${p.id}`)
      console.log(`   Slug: ${p.slug || '(none)'}`)
      console.log('')
    })
    if (noSlug.length > 10) {
      console.log(`   ... and ${noSlug.length - 10} more\n`)
    }
  }

  if (notPublished.length > 0) {
    console.log('\n⚠️  Programs NOT PUBLISHED (will 404):\n')
    notPublished.slice(0, 10).forEach((p, i) => {
      console.log(`${i + 1}. ${p.name}`)
      console.log(`   School: ${(p.schools as unknown as { name: string } | null)?.name || 'Unknown'}`)
      console.log(`   ID: ${p.id}`)
      console.log(`   Slug: ${p.slug}`)
      console.log(`   Published: ${p.is_published}`)
      console.log('')
    })
    if (notPublished.length > 10) {
      console.log(`   ... and ${notPublished.length - 10} more\n`)
    }
  }

  console.log('='.repeat(60))
  console.log('🔧 FIX OPTIONS\n')
  console.log('1. Generate slugs for programs missing them')
  console.log('2. Set is_published=true for all programs')
  console.log('3. Both (recommended)\n')
  console.log('='.repeat(60))
}

testProgramPages().catch(console.error)
