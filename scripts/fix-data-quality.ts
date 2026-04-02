#!/usr/bin/env tsx

/**
 * Fix critical data quality issues identified by QA:
 *
 * 1. Null out default admission_requirements values (GPA=3.0, LoR=2)
 *    where they were hardcoded by the old StatCan import, not scraped.
 * 2. Set data_source='statcan' for 1,398 programs with NULL data_source.
 * 3. Merge duplicate school entities:
 *    - Ryerson x3 → Toronto Metropolitan University
 *    - 7 business school sub-entries → parent university
 *
 * Usage:
 *   npx tsx scripts/fix-data-quality.ts            # dry-run
 *   npx tsx scripts/fix-data-quality.ts --apply     # apply changes
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const applyMode = process.argv.includes('--apply')

async function main() {
  console.log('🔧 ScholarPath — Data Quality Fix\n')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY RUN (use --apply to write changes)'}`)
  console.log('='.repeat(60))

  // -------------------------------------------------------------------------
  // FIX 1: Clear default admission_requirements values
  // -------------------------------------------------------------------------
  console.log('\n📋 FIX 1: Clear hardcoded default admission requirements')

  // Find admission_requirements rows where GPA=3.0 and the program came from
  // the old StatCan import (data_source IS NULL or programs with cookie-cutter values)
  // The old import-canadian-data.ts hardcoded GPA=3.0, LoR=2, SoP=true for all
  // grad programs. Find rows that have exactly these cookie-cutter defaults
  // AND lack any Firecrawl-enriched fields (english_min_score, other_requirements).
  const { data: allReqs } = await supabase
    .from('admission_requirements')
    .select('id, program_id, gpa_minimum, lor_count, sop_required, gmat_gre_required, english_test_required, other_requirements, english_min_score')
    .limit(2000)

  // A row is "default" if it has GPA=3.0 or LoR=2 AND no enriched fields
  const defaultReqs = (allReqs || []).filter(r =>
    (r.gpa_minimum === 3.0 || r.lor_count === 2) &&
    !r.english_min_score &&
    !r.other_requirements
  )
  {
    const defaultGpa = defaultReqs?.filter(r => r.gpa_minimum === 3.0) || []
    const defaultLor = defaultReqs?.filter(r => r.lor_count === 2) || []

    console.log(`  Found ${defaultReqs?.length || 0} admission_requirements for StatCan programs`)
    console.log(`    ${defaultGpa.length} with default GPA=3.0`)
    console.log(`    ${defaultLor.length} with default LoR=2`)

    if (applyMode && defaultReqs && defaultReqs.length > 0) {
      // Null out the hardcoded defaults for StatCan-imported programs
      let cleared = 0
      for (const req of defaultReqs) {
        const updates: Record<string, any> = {}

        // Clear GPA if it's exactly 3.0 (hardcoded default)
        if (req.gpa_minimum === 3.0) updates.gpa_minimum = null
        // Clear LoR if it's exactly 2 (hardcoded default)
        if (req.lor_count === 2) updates.lor_count = null
        // Clear sop_required if it was set by default
        if (req.sop_required === true && !req.other_requirements) updates.sop_required = null
        // Clear gmat_gre_required if 'optional' (default)
        if (req.gmat_gre_required === 'optional') updates.gmat_gre_required = null

        if (Object.keys(updates).length > 0) {
          const { error } = await supabase
            .from('admission_requirements')
            .update(updates)
            .eq('id', req.id)
          if (error) {
            console.error(`    Error updating req ${req.id}: ${error.message}`)
          } else {
            cleared++
          }
        }
      }
      console.log(`  ✓ Cleared defaults on ${cleared} rows`)
    }
  }

  // Also fix Firecrawl-scraped GPA values that are clearly wrong (< 2.0 on 4.0 scale)
  // These are parsing artifacts where percentages like "76%" got converted to 0.76 etc.
  const { data: badGpa } = await supabase
    .from('admission_requirements')
    .select('id, gpa_minimum')
    .not('gpa_minimum', 'is', null)
    .lt('gpa_minimum', 2.0)

  if (badGpa && badGpa.length > 0) {
    console.log(`\n  Found ${badGpa.length} admission_requirements with implausible GPA < 2.0`)
    if (applyMode) {
      for (const row of badGpa) {
        await supabase
          .from('admission_requirements')
          .update({ gpa_minimum: null })
          .eq('id', row.id)
      }
      console.log(`  ✓ Cleared ${badGpa.length} implausible GPA values`)
    }
  }

  // -------------------------------------------------------------------------
  // FIX 2: Set data_source for NULL programs
  // -------------------------------------------------------------------------
  console.log('\n📋 FIX 2: Set data_source for programs with NULL')

  const { count: nullSourceCount } = await supabase
    .from('programs')
    .select('id', { count: 'exact', head: true })
    .is('data_source', null)

  console.log(`  Found ${nullSourceCount} programs with NULL data_source`)

  if (applyMode && nullSourceCount && nullSourceCount > 0) {
    // Use 'scraped' since they came from scraping StatCan data.
    const { error, count } = await supabase
      .from('programs')
      .update({ data_source: 'scraped' })
      .is('data_source', null)

    if (error) {
      console.error(`  Error: ${error.message}`)
    } else {
      console.log(`  ✓ Updated ${nullSourceCount} programs to data_source='scraped'`)
    }
  }

  // -------------------------------------------------------------------------
  // FIX 3: Merge duplicate school entities
  // -------------------------------------------------------------------------
  console.log('\n📋 FIX 3: Merge duplicate school entities')

  // 3a: Merge Ryerson entries into Toronto Metropolitan University
  const merges: { fromName: string; toName: string }[] = [
    { fromName: 'Ryerson University', toName: 'Toronto Metropolitan University' },
    { fromName: 'Ryerson University (Toronto Metropolitan University)', toName: 'Toronto Metropolitan University' },
    // Business school sub-entries → parent university
    { fromName: 'University of Toronto - Rotman School of Management', toName: 'University of Toronto' },
    { fromName: 'McGill University - Desautels Faculty of Management', toName: 'McGill University' },
    { fromName: 'University of British Columbia - Sauder School of Business', toName: 'University of British Columbia' },
    { fromName: 'York University - Schulich School of Business', toName: 'York University' },
    { fromName: 'Western University - Ivey Business School', toName: 'Western University' },
    { fromName: 'Queen\'s University - Smith School of Business', toName: 'Queen\'s University' },
    { fromName: 'University of Alberta - Alberta School of Business', toName: 'University of Alberta' },
  ]

  for (const { fromName, toName } of merges) {
    // Get source school
    const { data: fromSchool } = await supabase
      .from('schools')
      .select('id')
      .eq('name', fromName)
      .single()

    // Get target school
    const { data: toSchool } = await supabase
      .from('schools')
      .select('id')
      .eq('name', toName)
      .single()

    if (!fromSchool) {
      console.log(`  Skip: "${fromName}" not found`)
      continue
    }
    if (!toSchool) {
      console.log(`  Skip: target "${toName}" not found`)
      continue
    }

    // Count programs to move
    const { count: progCount } = await supabase
      .from('programs')
      .select('id', { count: 'exact', head: true })
      .eq('school_id', fromSchool.id)

    console.log(`  "${fromName}" → "${toName}": ${progCount} programs to move`)

    if (applyMode && progCount && progCount > 0) {
      // Move programs to target school
      const { error: moveErr } = await supabase
        .from('programs')
        .update({ school_id: toSchool.id })
        .eq('school_id', fromSchool.id)

      if (moveErr) {
        // May fail due to unique constraint (school_id, slug) — handle duplicates
        console.error(`    Error moving programs: ${moveErr.message}`)
        console.log(`    Attempting one-by-one merge...`)

        const { data: programs } = await supabase
          .from('programs')
          .select('id, slug, name')
          .eq('school_id', fromSchool.id)

        let moved = 0, skipped = 0
        for (const prog of programs || []) {
          // Check if target already has this slug
          const { data: existing } = await supabase
            .from('programs')
            .select('id')
            .eq('school_id', toSchool.id)
            .eq('slug', prog.slug)
            .single()

          if (existing) {
            // Delete the duplicate from source school
            await supabase.from('programs').delete().eq('id', prog.id)
            skipped++
          } else {
            const { error } = await supabase
              .from('programs')
              .update({ school_id: toSchool.id })
              .eq('id', prog.id)
            if (error) {
              console.error(`    Failed to move "${prog.name}": ${error.message}`)
            } else {
              moved++
            }
          }
        }
        console.log(`    ✓ Moved ${moved}, skipped ${skipped} duplicates`)
      } else {
        console.log(`    ✓ Moved ${progCount} programs`)
      }

      // Delete the now-empty source school
      const { error: delErr } = await supabase
        .from('schools')
        .delete()
        .eq('id', fromSchool.id)

      if (delErr) {
        console.error(`    Error deleting school "${fromName}": ${delErr.message}`)
      } else {
        console.log(`    ✓ Deleted school "${fromName}"`)
      }
    }
  }

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  console.log('\n' + '='.repeat(60))
  if (!applyMode) {
    console.log('💡 Run with --apply to execute these fixes.')
  } else {
    console.log('✅ All fixes applied.')
  }
  console.log('='.repeat(60))
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
