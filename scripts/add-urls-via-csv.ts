import { createClient } from '@supabase/supabase-js'
import * as Papa from 'papaparse'
import * as fs from 'fs'
import * as dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

interface URLMapping {
  school_name: string
  program_name: string
  admissions_url: string
}

async function importURLsFromCSV(csvPath: string) {
  console.log('📂 Reading CSV file...\n')

  const csvContent = fs.readFileSync(csvPath, 'utf-8')
  const parsed = Papa.parse<URLMapping>(csvContent, {
    header: true,
    skipEmptyLines: true
  })

  const mappings = parsed.data
  console.log(`✅ Found ${mappings.length} URL mappings\n`)

  let updated = 0
  let notFound = 0
  let errors = 0

  for (const mapping of mappings) {
    const { school_name, program_name, admissions_url } = mapping

    if (!school_name || !program_name || !admissions_url) {
      console.log(`⚠️  Skipping invalid row: ${JSON.stringify(mapping)}`)
      continue
    }

    // Find the program in database
    const { data: programs, error: fetchError } = await supabase
      .from('programs')
      .select('id, name, schools(name)')
      .ilike('name', program_name)
      .eq('schools.name', school_name)
      .limit(1)

    if (fetchError) {
      console.error(`❌ Error fetching ${school_name} - ${program_name}:`, fetchError.message)
      errors++
      continue
    }

    if (!programs || programs.length === 0) {
      console.log(`⚠️  Not found: ${school_name} - ${program_name}`)
      notFound++
      continue
    }

    // Update the program with URL
    const { error: updateError } = await supabase
      .from('programs')
      .update({ admissions_url })
      .eq('id', programs[0].id)

    if (updateError) {
      console.error(`❌ Error updating ${program_name}:`, updateError.message)
      errors++
    } else {
      updated++
      console.log(`✅ Updated: ${school_name} - ${program_name}`)
      console.log(`   ${admissions_url}`)
    }
  }

  console.log('\n' + '='.repeat(60))
  console.log('📊 IMPORT SUMMARY')
  console.log('='.repeat(60))
  console.log(`Total mappings in CSV: ${mappings.length}`)
  console.log(`✅ Successfully updated: ${updated}`)
  console.log(`⚠️  Programs not found: ${notFound}`)
  console.log(`❌ Errors: ${errors}`)
  console.log('='.repeat(60) + '\n')
}

// Run the import
const csvPath = process.argv[2] || '/Users/mannyxu/Documents/Cursor/NewPathFinder/data/program-urls.csv'

if (!fs.existsSync(csvPath)) {
  console.error(`❌ CSV file not found: ${csvPath}`)
  console.log('\nUsage: npm run import:urls [path/to/urls.csv]')
  console.log('\nCSV format:')
  console.log('school_name,program_name,admissions_url')
  console.log('University of Toronto,Master of Computer Science,https://www.sgs.utoronto.ca/programs/computer-science/')
  process.exit(1)
}

importURLsFromCSV(csvPath).catch(console.error)
