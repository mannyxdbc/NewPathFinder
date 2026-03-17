import { createClient } from '@supabase/supabase-js'
import axios from 'axios'
import * as cheerio from 'cheerio'
import * as dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

// School-specific search strategies
const SCHOOL_STRATEGIES: Record<string, {
  searchUrl: (programName: string) => string
  extractLinks: (html: string, programName: string) => string[]
}> = {
  'University of Toronto': {
    searchUrl: (program) => `https://www.sgs.utoronto.ca/programs/?keywords=${encodeURIComponent(program)}`,
    extractLinks: (html, program) => {
      const $ = cheerio.load(html)
      const links: string[] = []
      $('a[href*="/programs/"]').each((i, el) => {
        const href = $(el).attr('href')
        if (href) {
          links.push(href.startsWith('http') ? href : `https://www.sgs.utoronto.ca${href}`)
        }
      })
      return links
    }
  },
  'University of British Columbia': {
    searchUrl: (program) => `https://www.grad.ubc.ca/prospective-students/graduate-degree-programs?search_api_views_fulltext=${encodeURIComponent(program)}`,
    extractLinks: (html, program) => {
      const $ = cheerio.load(html)
      const links: string[] = []
      $('a[href*="/graduate-degree-programs/"]').each((i, el) => {
        const href = $(el).attr('href')
        if (href) {
          links.push(href.startsWith('http') ? href : `https://www.grad.ubc.ca${href}`)
        }
      })
      return links
    }
  },
  'McGill University': {
    searchUrl: (program) => `https://www.mcgill.ca/gps/programs?search=${encodeURIComponent(program)}`,
    extractLinks: (html, program) => {
      const $ = cheerio.load(html)
      const links: string[] = []
      $('a').each((i, el) => {
        const href = $(el).attr('href')
        const text = $(el).text().toLowerCase()
        if (href && (text.includes(program.toLowerCase()) || text.includes('program'))) {
          links.push(href.startsWith('http') ? href : `https://www.mcgill.ca${href}`)
        }
      })
      return links
    }
  }
}

async function searchSchoolForProgram(schoolName: string, programName: string): Promise<string | null> {
  const strategy = SCHOOL_STRATEGIES[schoolName]
  if (!strategy) {
    return null
  }

  try {
    const searchUrl = strategy.searchUrl(programName)
    console.log(`  🔍 Searching: ${searchUrl}`)

    const response = await axios.get(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 15000
    })

    const links = strategy.extractLinks(response.data, programName)

    if (links.length > 0) {
      // Return the first link (usually most relevant)
      return links[0]
    }

    return null
  } catch (err: any) {
    console.error(`  ❌ Search failed:`, err.message)
    return null
  }
}

async function findAndUpdateURLs(limit: number = 50) {
  console.log('🚀 Starting intelligent URL discovery...\n')

  // Get programs without URLs from schools we have strategies for
  const schools = Object.keys(SCHOOL_STRATEGIES)

  const { data: programs, error } = await supabase
    .from('programs')
    .select('id, name, degree_type, schools!inner(name)')
    .in('schools.name', schools)
    .is('admissions_url', null)
    .eq('is_published', true)
    .limit(limit)

  if (error || !programs) {
    console.error('❌ Error fetching programs:', error)
    return
  }

  console.log(`✅ Found ${programs.length} programs to process\n`)

  const updates: Array<{ program: string, url: string }> = []
  let processed = 0

  for (const program of programs) {
    processed++
    const schoolName = (program.schools as unknown as { name: string } | null)?.name || ''

    console.log(`\n[${processed}/${programs.length}] ${schoolName} - ${program.name}`)

    const foundUrl = await searchSchoolForProgram(schoolName, program.name)

    if (foundUrl) {
      console.log(`  ✅ Found URL: ${foundUrl}`)

      // Update database
      const { error: updateError } = await supabase
        .from('programs')
        .update({ admissions_url: foundUrl })
        .eq('id', program.id)

      if (!updateError) {
        updates.push({
          program: `${schoolName} - ${program.name}`,
          url: foundUrl
        })
      } else {
        console.error(`  ❌ Update failed:`, updateError.message)
      }
    } else {
      console.log(`  ⚠️  No URL found`)
    }

    // Rate limiting
    await new Promise(resolve => setTimeout(resolve, 1000))
  }

  console.log('\n\n' + '='.repeat(60))
  console.log('📊 FINAL SUMMARY')
  console.log('='.repeat(60))
  console.log(`Programs processed: ${processed}`)
  console.log(`URLs found: ${updates.length}`)
  console.log(`Success rate: ${((updates.length / processed) * 100).toFixed(1)}%`)
  console.log('='.repeat(60) + '\n')

  // Save report
  const fs = require('fs')
  fs.writeFileSync(
    '/Users/mannyxu/Documents/Cursor/NewPathFinder/intelligent-url-report.json',
    JSON.stringify(updates, null, 2)
  )
}

// Get limit from command line or default to 50
const limit = parseInt(process.argv[2] || '50')
findAndUpdateURLs(limit).catch(console.error)
