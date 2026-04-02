#!/usr/bin/env tsx

/**
 * Import Canadian colleges, polytechnics, and trade schools into Supabase.
 *
 * This script adds school records for ~75 major Canadian colleges.
 * Programs can then be scraped individually using the Firecrawl scraper
 * or added via other import scripts.
 *
 * Usage:
 *   npx tsx scripts/import-colleges.ts            # dry-run
 *   npx tsx scripts/import-colleges.ts --apply     # insert into Supabase
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const applyMode = process.argv.includes('--apply')

interface CollegeEntry {
  name: string
  city: string
  province: string
  website: string
}

// ---------------------------------------------------------------------------
// Comprehensive list of Canadian colleges, polytechnics & trade schools
// ---------------------------------------------------------------------------

const CANADIAN_COLLEGES: CollegeEntry[] = [
  // ── British Columbia ──────────────────────────────────────────────────────
  { name: 'Camosun College', city: 'Victoria', province: 'BC', website: 'https://camosun.ca' },
  { name: 'Douglas College', city: 'New Westminster', province: 'BC', website: 'https://www.douglascollege.ca' },
  { name: 'Langara College', city: 'Vancouver', province: 'BC', website: 'https://langara.ca' },
  { name: 'Okanagan College', city: 'Kelowna', province: 'BC', website: 'https://www.okanagan.bc.ca' },
  { name: 'College of New Caledonia', city: 'Prince George', province: 'BC', website: 'https://cnc.bc.ca' },
  { name: 'Selkirk College', city: 'Castlegar', province: 'BC', website: 'https://selkirk.ca' },
  { name: 'North Island College', city: 'Courtenay', province: 'BC', website: 'https://www.nic.bc.ca' },
  { name: 'Columbia College', city: 'Vancouver', province: 'BC', website: 'https://www.columbiacollege.ca' },
  { name: 'College of the Rockies', city: 'Cranbrook', province: 'BC', website: 'https://cotr.bc.ca' },
  { name: 'Coast Mountain College', city: 'Terrace', province: 'BC', website: 'https://coastmountaincollege.ca' },
  { name: 'Vancouver Community College', city: 'Vancouver', province: 'BC', website: 'https://www.vcc.ca' },
  { name: 'Justice Institute of British Columbia', city: 'New Westminster', province: 'BC', website: 'https://www.jibc.ca' },
  { name: 'British Columbia Institute of Technology', city: 'Burnaby', province: 'BC', website: 'https://www.bcit.ca' },

  // ── Alberta ───────────────────────────────────────────────────────────────
  { name: 'SAIT', city: 'Calgary', province: 'AB', website: 'https://www.sait.ca' },
  { name: 'NAIT', city: 'Edmonton', province: 'AB', website: 'https://www.nait.ca' },
  { name: 'Bow Valley College', city: 'Calgary', province: 'AB', website: 'https://bowvalleycollege.ca' },
  { name: 'NorQuest College', city: 'Edmonton', province: 'AB', website: 'https://www.norquest.ca' },
  { name: 'Lethbridge College', city: 'Lethbridge', province: 'AB', website: 'https://lethbridgecollege.ca' },
  { name: 'Medicine Hat College', city: 'Medicine Hat', province: 'AB', website: 'https://www.mhc.ab.ca' },
  { name: 'Olds College of Agriculture & Technology', city: 'Olds', province: 'AB', website: 'https://www.oldscollege.ca' },
  { name: 'Lakeland College', city: 'Vermilion', province: 'AB', website: 'https://www.lakelandcollege.ca' },
  { name: 'Northwestern Polytechnic', city: 'Grande Prairie', province: 'AB', website: 'https://www.nwpolytech.ca' },
  { name: 'Red Deer Polytechnic', city: 'Red Deer', province: 'AB', website: 'https://rdpolytech.ca' },
  { name: 'Keyano College', city: 'Fort McMurray', province: 'AB', website: 'https://www.keyano.ca' },

  // ── Saskatchewan ──────────────────────────────────────────────────────────
  { name: 'Saskatchewan Polytechnic', city: 'Saskatoon', province: 'SK', website: 'https://saskpolytech.ca' },
  { name: 'Carlton Trail College', city: 'Humboldt', province: 'SK', website: 'https://www.carltontrailcollege.com' },
  { name: 'Great Plains College', city: 'Swift Current', province: 'SK', website: 'https://www.greatplainscollege.ca' },
  { name: 'Parkland College', city: 'Yorkton', province: 'SK', website: 'https://www.parklandcollege.sk.ca' },

  // ── Manitoba ──────────────────────────────────────────────────────────────
  { name: 'Red River College Polytechnic', city: 'Winnipeg', province: 'MB', website: 'https://www.rrc.ca' },
  { name: 'Assiniboine Community College', city: 'Brandon', province: 'MB', website: 'https://assiniboine.net' },
  { name: 'University College of the North', city: 'The Pas', province: 'MB', website: 'https://www.ucn.ca' },

  // ── Ontario ───────────────────────────────────────────────────────────────
  { name: 'Seneca Polytechnic', city: 'Toronto', province: 'ON', website: 'https://www.senecapolytechnic.ca' },
  { name: 'Humber Polytechnic', city: 'Toronto', province: 'ON', website: 'https://humber.ca' },
  { name: 'George Brown College', city: 'Toronto', province: 'ON', website: 'https://www.georgebrown.ca' },
  { name: 'Sheridan College', city: 'Oakville', province: 'ON', website: 'https://www.sheridancollege.ca' },
  { name: 'Centennial College', city: 'Toronto', province: 'ON', website: 'https://www.centennialcollege.ca' },
  { name: 'Conestoga College', city: 'Kitchener', province: 'ON', website: 'https://www.conestogac.on.ca' },
  { name: 'Algonquin College', city: 'Ottawa', province: 'ON', website: 'https://www.algonquincollege.com' },
  { name: 'Fanshawe College', city: 'London', province: 'ON', website: 'https://www.fanshawec.ca' },
  { name: 'Mohawk College', city: 'Hamilton', province: 'ON', website: 'https://www.mohawkcollege.ca' },
  { name: 'Durham College', city: 'Oshawa', province: 'ON', website: 'https://durhamcollege.ca' },
  { name: 'Niagara College', city: 'Welland', province: 'ON', website: 'https://www.niagaracollege.ca' },
  { name: 'Georgian College', city: 'Barrie', province: 'ON', website: 'https://www.georgiancollege.ca' },
  { name: 'St. Lawrence College', city: 'Kingston', province: 'ON', website: 'https://www.stlawrencecollege.ca' },
  { name: 'Fleming College', city: 'Peterborough', province: 'ON', website: 'https://flemingcollege.ca' },
  { name: 'Lambton College', city: 'Sarnia', province: 'ON', website: 'https://www.lambtoncollege.ca' },
  { name: 'Loyalist College', city: 'Belleville', province: 'ON', website: 'https://www.loyalistcollege.com' },
  { name: 'Cambrian College', city: 'Sudbury', province: 'ON', website: 'https://cambriancollege.ca' },
  { name: 'Confederation College', city: 'Thunder Bay', province: 'ON', website: 'https://www.confederationcollege.ca' },
  { name: 'La Cité', city: 'Ottawa', province: 'ON', website: 'https://www.collegelacite.ca' },
  { name: 'Collège Boréal', city: 'Sudbury', province: 'ON', website: 'https://www.collegeboreal.ca' },
  { name: 'Canadore College', city: 'North Bay', province: 'ON', website: 'https://www.canadorecollege.ca' },
  { name: 'Sault College', city: 'Sault Ste. Marie', province: 'ON', website: 'https://www.saultcollege.ca' },
  { name: 'Northern College', city: 'Timmins', province: 'ON', website: 'https://www.northerncollege.ca' },
  { name: 'St. Clair College', city: 'Windsor', province: 'ON', website: 'https://www.stclaircollege.ca' },

  // ── Quebec ────────────────────────────────────────────────────────────────
  { name: 'Dawson College', city: 'Montreal', province: 'QC', website: 'https://www.dawsoncollege.qc.ca' },
  { name: 'Vanier College', city: 'Montreal', province: 'QC', website: 'https://www.vaniercollege.qc.ca' },
  { name: 'John Abbott College', city: 'Sainte-Anne-de-Bellevue', province: 'QC', website: 'https://www.johnabbott.qc.ca' },
  { name: 'Champlain College', city: 'Sherbrooke', province: 'QC', website: 'https://www.champlaincollege.qc.ca' },
  { name: 'Heritage College', city: 'Gatineau', province: 'QC', website: 'https://www.cegep-heritage.qc.ca' },
  { name: 'Cégep du Vieux Montréal', city: 'Montreal', province: 'QC', website: 'https://www.cvm.qc.ca' },
  { name: 'Cégep de Sherbrooke', city: 'Sherbrooke', province: 'QC', website: 'https://www.cegepsherbrooke.qc.ca' },
  { name: 'Cégep Limoilou', city: 'Quebec City', province: 'QC', website: 'https://www.cegeplimoilou.ca' },

  // ── Nova Scotia ───────────────────────────────────────────────────────────
  { name: 'Nova Scotia Community College', city: 'Halifax', province: 'NS', website: 'https://www.nscc.ca' },

  // ── New Brunswick ─────────────────────────────────────────────────────────
  { name: 'New Brunswick Community College', city: 'Fredericton', province: 'NB', website: 'https://nbcc.ca' },
  { name: 'Collège communautaire du Nouveau-Brunswick', city: 'Bathurst', province: 'NB', website: 'https://ccnb.ca' },

  // ── Prince Edward Island ──────────────────────────────────────────────────
  { name: 'Holland College', city: 'Charlottetown', province: 'PE', website: 'https://www.hollandcollege.com' },

  // ── Newfoundland & Labrador ───────────────────────────────────────────────
  { name: 'College of the North Atlantic', city: "St. John's", province: 'NL', website: 'https://www.cna.nl.ca' },
  { name: 'Marine Institute', city: "St. John's", province: 'NL', website: 'https://www.mi.mun.ca' },

  // ── Territories ───────────────────────────────────────────────────────────
  { name: 'Aurora College', city: 'Yellowknife', province: 'NT', website: 'https://www.auroracollege.nt.ca' },
  { name: 'Yukon University', city: 'Whitehorse', province: 'YT', website: 'https://www.yukonu.ca' },
  { name: 'Nunavut Arctic College', city: 'Iqaluit', province: 'NU', website: 'https://www.arcticcollege.ca' },
]

// ---------------------------------------------------------------------------
// Slug helper
// ---------------------------------------------------------------------------

function toSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log('🏫 ScholarPath — Import Canadian Colleges & Polytechnics\n')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY RUN (use --apply to write changes)'}`)
  console.log(`  Colleges to process: ${CANADIAN_COLLEGES.length}`)
  console.log('='.repeat(60))

  // Check which schools already exist
  const { data: existingSchools } = await supabase
    .from('schools')
    .select('name, slug')

  const existingSlugs = new Set((existingSchools || []).map(s => s.slug))
  const existingNames = new Set((existingSchools || []).map(s => s.name.toLowerCase()))

  let added = 0
  let skipped = 0
  const byProvince: Record<string, number> = {}

  for (const college of CANADIAN_COLLEGES) {
    const slug = toSlug(college.name)
    const prov = college.province

    // Check for duplicates by slug or name
    if (existingSlugs.has(slug) || existingNames.has(college.name.toLowerCase())) {
      console.log(`  ⏭️  Skip (exists): ${college.name}`)
      skipped++
      continue
    }

    byProvince[prov] = (byProvince[prov] || 0) + 1

    if (applyMode) {
      const { error } = await supabase.from('schools').insert({
        name: college.name,
        slug,
        website: college.website,
        city: college.city,
        state_province: college.province,
        country: 'CA',
      })

      if (error) {
        console.error(`  ✗ Error inserting ${college.name}: ${error.message}`)
      } else {
        console.log(`  ✓ Added: ${college.name} (${college.city}, ${prov})`)
        added++
      }
    } else {
      console.log(`  + Would add: ${college.name} (${college.city}, ${prov})`)
      added++
    }
  }

  // Summary
  console.log('\n' + '='.repeat(60))
  console.log('📊 Summary:')
  console.log(`  New colleges: ${added}`)
  console.log(`  Skipped (already exist): ${skipped}`)
  console.log(`  By province:`)
  for (const [prov, count] of Object.entries(byProvince).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${prov}: ${count}`)
  }

  if (!applyMode) {
    console.log('\n💡 Run with --apply to insert these colleges into Supabase.')
  } else {
    console.log('\n✅ Done. Colleges added to the schools table.')
    console.log('   Next: use the Firecrawl scraper to add programs for these schools.')
  }
}

main().catch(err => {
  console.error('Fatal error:', err)
  process.exit(1)
})
