import { createClient } from '@supabase/supabase-js'
import axios from 'axios'
import * as cheerio from 'cheerio'
import * as dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

// Major Canadian universities' graduate program directories
const GRAD_DIRECTORIES = {
  'University of Toronto': {
    url: 'https://www.sgs.utoronto.ca/programs/',
    selector: 'a[href*="/programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://www.sgs.utoronto.ca${href}`
  },
  'University of British Columbia': {
    url: 'https://www.grad.ubc.ca/prospective-students/graduate-degree-programs',
    selector: 'a[href*="/graduate-degree-programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://www.grad.ubc.ca${href}`
  },
  'McGill University': {
    url: 'https://www.mcgill.ca/gps/programs',
    selector: 'a[href*="/programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://www.mcgill.ca${href}`
  },
  'Simon Fraser University': {
    url: 'https://www.sfu.ca/gradstudies/apply/programs.html',
    selector: 'a[href*="/programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://www.sfu.ca${href}`
  },
  'York University': {
    url: 'https://www.yorku.ca/gradstudies/programs/',
    selector: 'a[href*="/programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://www.yorku.ca${href}`
  },
  'University of Alberta': {
    url: 'https://www.ualberta.ca/graduate-programs/index.html',
    selector: 'a[href*="/programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://www.ualberta.ca${href}`
  },
  'University of Calgary': {
    url: 'https://grad.ucalgary.ca/future-students/explore-programs',
    selector: 'a[href*="/programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://grad.ucalgary.ca${href}`
  },
  'McMaster University': {
    url: 'https://gs.mcmaster.ca/programs/',
    selector: 'a[href*="/program/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://gs.mcmaster.ca${href}`
  },
  'University of Waterloo': {
    url: 'https://uwaterloo.ca/graduate-studies-postdoctoral-affairs/future-students/programs',
    selector: 'a[href*="/programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://uwaterloo.ca${href}`
  },
  'Western University': {
    url: 'https://grad.uwo.ca/programs/index.html',
    selector: 'a[href*="program.cfm"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://grad.uwo.ca${href}`
  },
  "Queen's University": {
    url: 'https://www.queensu.ca/grad-postdoc/grad-studies/programs',
    selector: 'a[href*="/programs/"]',
    urlTransform: (href: string) => href.startsWith('http') ? href : `https://www.queensu.ca${href}`
  }
}

interface ProgramLink {
  name: string
  url: string
}

async function scrapeSchoolProgramDirectory(schoolName: string): Promise<ProgramLink[]> {
  const config = GRAD_DIRECTORIES[schoolName as keyof typeof GRAD_DIRECTORIES]
  if (!config) return []

  try {
    console.log(`  📡 Fetching ${schoolName} program directory...`)

    const response = await axios.get(config.url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
      },
      timeout: 15000
    })

    const $ = cheerio.load(response.data)
    const links: ProgramLink[] = []

    $(config.selector).each((i, el) => {
      const href = $(el).attr('href')
      const text = $(el).text().trim()

      if (href && text) {
        const fullUrl = config.urlTransform(href)
        links.push({ name: text, url: fullUrl })
      }
    })

    console.log(`  ✅ Found ${links.length} program links`)
    return links

  } catch (err: any) {
    console.error(`  ❌ Error scraping ${schoolName}:`, err.message)
    return []
  }
}

function fuzzyMatch(programName: string, linkText: string): boolean {
  const normalize = (s: string) => s.toLowerCase()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  const pName = normalize(programName)
  const lText = normalize(linkText)

  // Direct match
  if (lText.includes(pName) || pName.includes(lText)) return true

  // Word-by-word match
  const pWords = pName.split(' ').filter(w => w.length > 3)
  const lWords = lText.split(' ')

  const matchedWords = pWords.filter(pw =>
    lWords.some(lw => lw.includes(pw) || pw.includes(lw))
  )

  // If 60%+ of significant words match, consider it a match
  return matchedWords.length / pWords.length >= 0.6
}

async function fixUrlsForSchool(schoolName: string) {
  console.log(`\n🏫 Processing ${schoolName}...\n`)

  // Scrape the school's program directory
  const programLinks = await scrapeSchoolProgramDirectory(schoolName)

  if (programLinks.length === 0) {
    console.log(`  ⚠️  No program links found, skipping`)
    return
  }

  // Get programs from database for this school
  const { data: programs, error } = await supabase
    .from('programs')
    .select('id, name, slug, degree_type, admissions_url, schools!inner(name)')
    .eq('schools.name', schoolName)
    .eq('is_published', true)
    .is('admissions_url', null)

  if (error || !programs || programs.length === 0) {
    console.log(`  ⚠️  No programs in database without URLs`)
    return
  }

  console.log(`  📚 Found ${programs.length} programs to match\n`)

  const updates: Array<{ id: string, url: string, program: string, match: string }> = []

  for (const program of programs) {
    // Try to find a matching link
    const match = programLinks.find(link =>
      fuzzyMatch(program.name, link.name) ||
      fuzzyMatch(program.degree_type, link.name)
    )

    if (match) {
      updates.push({
        id: program.id,
        url: match.url,
        program: program.name,
        match: match.name
      })
      console.log(`  ✅ ${program.name} → ${match.name}`)
      console.log(`     ${match.url}`)
    }
  }

  console.log(`\n  📊 Matched ${updates.length}/${programs.length} programs`)

  if (updates.length > 0) {
    console.log(`\n  💾 Updating database...\n`)

    for (const update of updates) {
      const { error } = await supabase
        .from('programs')
        .update({ admissions_url: update.url })
        .eq('id', update.id)

      if (error) {
        console.error(`  ❌ Failed to update ${update.program}:`, error.message)
      }
    }

    console.log(`  ✅ Updated ${updates.length} programs`)
  }

  return updates
}

async function fixAllSchools() {
  console.log('🚀 Starting automated URL discovery and fix...\n')

  const schools = Object.keys(GRAD_DIRECTORIES)
  const allUpdates: any[] = []

  for (const school of schools) {
    const updates = await fixUrlsForSchool(school)
    if (updates) {
      allUpdates.push(...updates)
    }

    // Rate limit between schools
    await new Promise(resolve => setTimeout(resolve, 2000))
  }

  console.log('\n\n' + '='.repeat(60))
  console.log('📊 FINAL SUMMARY')
  console.log('='.repeat(60))
  console.log(`\nTotal schools processed: ${schools.length}`)
  console.log(`Total URLs added: ${allUpdates.length}\n`)

  // Save report
  const fs = require('fs')
  const reportPath = '/Users/mannyxu/Documents/Cursor/NewPathFinder/url-fix-full-report.json'
  fs.writeFileSync(reportPath, JSON.stringify(allUpdates, null, 2))
  console.log(`💾 Full report saved to: ${reportPath}\n`)
}

fixAllSchools().catch(console.error)
