import { createClient } from '@supabase/supabase-js'
import axios from 'axios'
import * as cheerio from 'cheerio'
import * as dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing Supabase credentials in .env.local')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

// School-specific URL patterns for finding program pages
const SCHOOL_PATTERNS: Record<string, {
  baseUrl: string,
  searchPath?: string,
  programPattern: (programName: string, degreeType: string) => string[]
}> = {
  'University of Toronto': {
    baseUrl: 'https://www.sgs.utoronto.ca',
    programPattern: (name, degree) => [
      `https://www.sgs.utoronto.ca/programs/${name.toLowerCase().replace(/\s+/g, '-')}/`,
      `https://www.rotman.utoronto.ca/programmes/${name.toLowerCase().replace(/\s+/g, '-')}`,
      `https://www.rotman.utoronto.ca/programsandcourses/${name.toLowerCase().replace(/\s+/g, '-')}`
    ]
  },
  'University of British Columbia': {
    baseUrl: 'https://www.grad.ubc.ca',
    programPattern: (name, degree) => [
      `https://www.grad.ubc.ca/prospective-students/graduate-degree-programs/${degree.toLowerCase().replace(/\s+/g, '-')}-${name.toLowerCase().replace(/\s+/g, '-')}`,
      `https://www.sauder.ubc.ca/programs/${name.toLowerCase().replace(/\s+/g, '-')}`
    ]
  },
  'McGill University': {
    baseUrl: 'https://www.mcgill.ca/graduate admissions',
    programPattern: (name, degree) => [
      `https://www.mcgill.ca/desautels/programs/mba`,
      `https://www.mcgill.ca/desautels/programs/${name.toLowerCase().replace(/\s+/g, '-')}`
    ]
  },
  'Simon Fraser University': {
    baseUrl: 'https://www.sfu.ca',
    programPattern: (name, degree) => [
      `https://www.sfu.ca/gradstudies/programs/${name.toLowerCase().replace(/\s+/g, '-')}.html`,
      `https://beedie.sfu.ca/programs/${name.toLowerCase().replace(/\s+/g, '-')}`
    ]
  },
  'York University': {
    baseUrl: 'https://www.yorku.ca',
    programPattern: (name, degree) => [
      `https://schulich.yorku.ca/programs/mba/`,
      `https://schulich.yorku.ca/programs/${name.toLowerCase().replace(/\s+/g, '-')}/`
    ]
  },
  'University of Alberta': {
    baseUrl: 'https://www.ualberta.ca',
    programPattern: (name, degree) => [
      `https://www.ualberta.ca/business/programs/graduate/${name.toLowerCase().replace(/\s+/g, '-')}/index.html`
    ]
  },
  'University of Calgary': {
    baseUrl: 'https://grad.ucalgary.ca',
    programPattern: (name, degree) => [
      `https://grad.ucalgary.ca/future-students/explore-programs/${name.toLowerCase().replace(/\s+/g, '-')}`
    ]
  },
  'McMaster University': {
    baseUrl: 'https://gs.mcmaster.ca',
    programPattern: (name, degree) => [
      `https://gs.mcmaster.ca/program/${name.toLowerCase().replace(/\s+/g, '-')}/`
    ]
  },
  'University of Waterloo': {
    baseUrl: 'https://uwaterloo.ca',
    programPattern: (name, degree) => [
      `https://uwaterloo.ca/graduate-studies-postdoctoral-affairs/future-students/programs/${name.toLowerCase().replace(/\s+/g, '-')}`
    ]
  },
  'Western University': {
    baseUrl: 'https://www.uwo.ca',
    programPattern: (name, degree) => [
      `https://www.ivey.uwo.ca/programs/mba/`,
      `https://grad.uwo.ca/programs/program.cfm?id=${name.toLowerCase().replace(/\s+/g, '_')}`
    ]
  },
  "Queen's University": {
    baseUrl: 'https://www.queensu.ca',
    programPattern: (name, degree) => [
      `https://smith.queensu.ca/grad_studies/mba/index.php`,
      `https://www.queensu.ca/grad-postdoc/grad-studies/programs/${name.toLowerCase().replace(/\s+/g, '-')}`
    ]
  }
}

async function searchGoogleForProgramUrl(schoolName: string, programName: string, degreeType: string): Promise<string | null> {
  try {
    // Construct a search query
    const query = `${schoolName} ${programName} ${degreeType} graduate program admissions`
    const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`

    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 10000
    })

    const $ = cheerio.load(response.data)

    // Try to extract first result URL
    const firstResult = $('a').filter((i, el) => {
      const href = $(el).attr('href')
      return !!(href && href.includes('/url?q=') && !href.includes('google.com'))
    }).first()

    if (firstResult.length) {
      const href = firstResult.attr('href')
      if (href) {
        const match = href.match(/\/url\?q=([^&]+)/)
        if (match) {
          return decodeURIComponent(match[1])
        }
      }
    }

    return null
  } catch (err) {
    return null
  }
}

async function findProgramUrl(schoolName: string, programName: string, degreeType: string): Promise<string | null> {
  // Try school-specific patterns first
  const schoolPattern = SCHOOL_PATTERNS[schoolName]

  if (schoolPattern) {
    const candidates = schoolPattern.programPattern(programName, degreeType)

    for (const url of candidates) {
      try {
        const response = await axios.head(url, {
          timeout: 5000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
          },
          maxRedirects: 5
        })

        if (response.status >= 200 && response.status < 400) {
          return url
        }
      } catch (err) {
        // URL doesn't work, try next
        continue
      }
    }
  }

  // Fallback: try to construct a generic URL
  // This won't work for most cases but worth trying
  return null
}

async function fixAllProgramLinks() {
  console.log('🔧 Fetching programs without admissions URLs...\n')

  const { data: programs, error } = await supabase
    .from('programs')
    .select('id, name, slug, degree_type, admissions_url, schools(name)')
    .eq('is_published', true)
    .is('admissions_url', null)

  if (error) {
    console.error('❌ Error fetching programs:', error)
    return
  }

  console.log(`✅ Found ${programs.length} programs without URLs\n`)
  console.log('🔍 Attempting to find correct URLs...\n')

  const updates: Array<{ id: string, url: string, program: string }> = []
  let processed = 0

  for (const program of programs.slice(0, 100)) { // Process first 100 for now
    processed++
    if (processed % 10 === 0) {
      console.log(`Progress: ${processed}/${Math.min(100, programs.length)}...`)
    }

    const schoolName = (program.schools as unknown as { name: string } | null)?.name || ''
    const foundUrl = await findProgramUrl(schoolName, program.name, program.degree_type)

    if (foundUrl) {
      updates.push({
        id: program.id,
        url: foundUrl,
        program: `${schoolName} - ${program.name}`
      })
      console.log(`✅ Found: ${program.name} → ${foundUrl}`)
    }

    // Rate limit
    await new Promise(resolve => setTimeout(resolve, 200))
  }

  console.log(`\n\n📊 RESULTS:\n`)
  console.log(`Total processed: ${processed}`)
  console.log(`URLs found: ${updates.length}`)
  console.log(`Success rate: ${((updates.length / processed) * 100).toFixed(1)}%\n`)

  if (updates.length > 0) {
    console.log('🔄 Updating database...\n')

    for (const update of updates) {
      const { error } = await supabase
        .from('programs')
        .update({ admissions_url: update.url })
        .eq('id', update.id)

      if (error) {
        console.error(`❌ Failed to update ${update.program}:`, error.message)
      } else {
        console.log(`✅ Updated: ${update.program}`)
      }
    }

    console.log(`\n✅ Database updated with ${updates.length} new URLs`)
  } else {
    console.log('⚠️  No URLs found to update')
  }

  // Save report
  const fs = require('fs')
  const reportPath = '/Users/mannyxu/Documents/Cursor/NewPathFinder/link-fix-report.json'
  fs.writeFileSync(reportPath, JSON.stringify(updates, null, 2))
  console.log(`\n💾 Report saved to: ${reportPath}`)
}

fixAllProgramLinks().catch(console.error)
