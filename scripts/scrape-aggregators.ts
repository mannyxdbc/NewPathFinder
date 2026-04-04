#!/usr/bin/env tsx

/**
 * Import structured program data from Canadian college aggregator APIs.
 *
 * Ontario Colleges (ontariocolleges.ca) uses Algolia — we query their
 * public search API directly for 8000+ program records with descriptions,
 * duration, credential type, delivery format, and more.
 *
 * Usage:
 *   npx tsx scripts/scrape-aggregators.ts                          # dry-run
 *   npx tsx scripts/scrape-aggregators.ts --apply                  # write to Supabase
 *   npx tsx scripts/scrape-aggregators.ts --school "Durham"        # single college
 *   npx tsx scripts/scrape-aggregators.ts --max 20                 # limit per college
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
const supabase = createClient(supabaseUrl, supabaseKey)

const args = process.argv.slice(2)
function getArg(flag: string): string | undefined {
  const idx = args.indexOf(flag)
  return idx !== -1 && idx + 1 < args.length ? args[idx + 1] : undefined
}

const applyMode = args.includes('--apply')
const schoolFilter = getArg('--school')
const maxPerCollege = parseInt(getArg('--max') || '500', 10)

// ---------------------------------------------------------------------------
// Algolia config for Ontario Colleges
// ---------------------------------------------------------------------------
const ALGOLIA_APP_ID = '6C7TQDV5UT'
// Public search-only key (Algolia's architecture requires this to be client-side; it's read-only and rate-limited)
const ALGOLIA_API_KEY = '100061233bd021c01dd3a146225e2155'
const ALGOLIA_INDEX = 'prod_ontcol_program_intakes'

// Map Algolia college names → our DB school names
const COLLEGE_NAME_MAP: Record<string, string> = {
  'Algonquin': 'Algonquin College',
  'Boréal': 'Collège Boréal',
  'Cambrian': 'Cambrian College',
  'Canadore': 'Canadore College',
  'Centennial': 'Centennial College',
  'Conestoga': 'Conestoga College',
  'Confederation': 'Confederation College',
  'Durham': 'Durham College',
  'Fanshawe': 'Fanshawe College',
  'Fleming': 'Fleming College',
  'George Brown': 'George Brown College',
  'Georgian': 'Georgian College',
  'Humber': 'Humber Polytechnic',
  'La Cité': 'La Cité',
  'Lambton': 'Lambton College',
  'Loyalist': 'Loyalist College',
  'Michener': 'The Michener Institute',
  'Mohawk': 'Mohawk College',
  'Niagara': 'Niagara College',
  'Northern': 'Northern College',
  'Sault': 'Sault College',
  'Seneca': 'Seneca Polytechnic',
  'Sheridan': 'Sheridan College',
  'St. Clair': 'St. Clair College',
  'St. Lawrence': 'St. Lawrence College',
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface AlgoliaHit {
  ProgramTitle: string
  ProgramDescription: string
  ProgramCode: string
  ProgramId: string
  CollegeName: string
  CollegeCode: string
  CampusName: string
  CampusCity: string
  ProgramCredentialEnglish: string
  ProgramLength: number
  ProgramLengthUnitOfMeasureEnglishName: string
  ProgramLengthGroupEnglish: string
  ProgramDeliveryEnglish: string
  ProgramTypeEnglish: string
  ProgramLevelEnglish: string
  ProgramCollegeUrl: string
  ProgramHighlyCompetitiveEnglish: string
  ProgramLanguageOfInstructionEnglish: string
  IntakeAvailabilityEnglish: string
  FullIntakeStartDate: string
  ProgramCategory1English: string
  ProgramSubCategory1English: string
  McuTitleEnglish: string
  CollegeAndProgramUniqueKey: string
}

interface UniqueProgram {
  title: string
  description: string
  code: string
  collegeName: string
  collegeCode: string
  credential: string
  durationSemesters: number
  durationMonths: number | null
  delivery: string
  level: string
  collegeUrl: string
  highlyCompetitive: boolean
  language: string
  category: string
  subcategory: string
  campuses: string[]
  startDates: string[]
}

// ---------------------------------------------------------------------------
// Query Algolia API
// ---------------------------------------------------------------------------
async function queryAlgolia(
  query: string,
  filters: string,
  hitsPerPage: number,
  page: number,
): Promise<{ hits: AlgoliaHit[]; nbHits: number; nbPages: number }> {
  const params = new URLSearchParams({
    query,
    hitsPerPage: String(hitsPerPage),
    page: String(page),
    filters,
    attributesToRetrieve: [
      'ProgramTitle', 'ProgramDescription', 'ProgramCode', 'ProgramId',
      'CollegeName', 'CollegeCode', 'CampusName', 'CampusCity',
      'ProgramCredentialEnglish', 'ProgramLength',
      'ProgramLengthUnitOfMeasureEnglishName', 'ProgramLengthGroupEnglish',
      'ProgramDeliveryEnglish', 'ProgramTypeEnglish', 'ProgramLevelEnglish',
      'ProgramCollegeUrl', 'ProgramHighlyCompetitiveEnglish',
      'ProgramLanguageOfInstructionEnglish', 'FullIntakeStartDate',
      'ProgramCategory1English', 'ProgramSubCategory1English',
      'McuTitleEnglish', 'CollegeAndProgramUniqueKey',
    ].join(','),
  }).toString()

  const resp = await fetch(
    `https://${ALGOLIA_APP_ID}-dsn.algolia.net/1/indexes/*/queries`,
    {
      method: 'POST',
      headers: {
        'x-algolia-api-key': ALGOLIA_API_KEY,
        'x-algolia-application-id': ALGOLIA_APP_ID,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [{ indexName: ALGOLIA_INDEX, params }],
      }),
    },
  )

  if (!resp.ok) {
    console.log(`  ✗ Algolia error: ${resp.status} ${resp.statusText}`)
    return { hits: [], nbHits: 0, nbPages: 0 }
  }
  const data = await resp.json()
  return data.results?.[0] ?? { hits: [], nbHits: 0, nbPages: 0 }
}

// ---------------------------------------------------------------------------
// Deduplicate intakes into unique programs
// ---------------------------------------------------------------------------
function deduplicatePrograms(hits: AlgoliaHit[]): UniqueProgram[] {
  const map = new Map<string, UniqueProgram>()

  for (const hit of hits) {
    // Key by college + program code (not intake)
    const key = `${hit.CollegeCode}|${hit.ProgramCode}`

    if (!map.has(key)) {
      const durationSemesters = hit.ProgramLength || 0
      let durationMonths: number | null = null
      const unit = (hit.ProgramLengthUnitOfMeasureEnglishName || '').toLowerCase()
      if (unit.includes('semester')) {
        durationMonths = Math.round(durationSemesters * 4)
      } else if (unit.includes('year')) {
        durationMonths = Math.round(durationSemesters * 12)
      } else if (unit.includes('month')) {
        durationMonths = Math.round(durationSemesters)
      } else if (unit.includes('week')) {
        durationMonths = Math.round(durationSemesters / 4.33)
      }
      // Schema requires duration_months > 0; null out zeroes
      if (durationMonths !== null && durationMonths < 1) durationMonths = null

      map.set(key, {
        title: hit.ProgramTitle,
        description: hit.ProgramDescription || '',
        code: hit.ProgramCode,
        collegeName: hit.CollegeName,
        collegeCode: hit.CollegeCode,
        credential: hit.ProgramCredentialEnglish || '',
        durationSemesters,
        durationMonths,
        delivery: hit.ProgramDeliveryEnglish || '',
        level: hit.ProgramLevelEnglish || '',
        collegeUrl: hit.ProgramCollegeUrl || '',
        highlyCompetitive: hit.ProgramHighlyCompetitiveEnglish === 'Yes',
        language: hit.ProgramLanguageOfInstructionEnglish || 'English',
        category: hit.ProgramCategory1English || '',
        subcategory: hit.ProgramSubCategory1English || '',
        campuses: [hit.CampusName].filter(Boolean),
        startDates: hit.FullIntakeStartDate ? [hit.FullIntakeStartDate] : [],
      })
    } else {
      const existing = map.get(key)!
      if (hit.CampusName && !existing.campuses.includes(hit.CampusName)) {
        existing.campuses.push(hit.CampusName)
      }
      if (hit.FullIntakeStartDate && !existing.startDates.includes(hit.FullIntakeStartDate)) {
        existing.startDates.push(hit.FullIntakeStartDate)
      }
    }
  }

  return Array.from(map.values())
}

// ---------------------------------------------------------------------------
// Map credential to our degree_type
// ---------------------------------------------------------------------------
function mapCredential(credential: string): string {
  const c = credential.toLowerCase()
  if (c.includes("master")) return "Master's"
  if (c.includes("bachelor")) return "Bachelor's"
  if (c.includes("graduate certificate")) return "Postgraduate Certificate"
  if (c.includes("advanced diploma")) return "Advanced Diploma"
  if (c.includes("diploma")) return "Diploma"
  if (c.includes("certificate")) return "Certificate"
  if (c.includes("degree")) return "Bachelor's"
  return credential || 'Certificate'
}

// Map credential to program level
function mapLevel(credential: string): string {
  const c = credential.toLowerCase()
  if (c.includes("master")) return "graduate"
  if (c.includes("bachelor") || c.includes("degree")) return "undergraduate"
  if (c.includes("graduate certificate")) return "graduate"
  return "undergraduate"
}

// Map delivery to format
function mapFormat(delivery: string): string | null {
  const d = delivery.toLowerCase()
  if (d.includes('full time')) return 'full-time'
  if (d.includes('part time')) return 'part-time'
  if (d.includes('online') || d.includes('distance')) return 'online'
  return null
}

// ---------------------------------------------------------------------------
// Match and upsert to Supabase
// ---------------------------------------------------------------------------
async function processCollege(
  collegeName: string,
  programs: UniqueProgram[],
  schoolId: string,
  levelMap: Map<string, string>,
): Promise<{ matched: number; created: number; updated: number; durations: number; descriptions: number }> {
  const stats = { matched: 0, created: 0, updated: 0, durations: 0, descriptions: 0 }

  // Get existing programs for this school
  const { data: existingPrograms } = await supabase
    .from('programs')
    .select('id, name, slug, description, duration_months, degree_type, format')
    .eq('school_id', schoolId)

  const existingMap = new Map<string, typeof existingPrograms extends (infer T)[] | null ? T : never>()
  for (const p of existingPrograms || []) {
    existingMap.set(p.name.toLowerCase().trim(), p)
    // Also key by slug for fuzzy matching
    existingMap.set(p.slug, p)
  }

  for (const prog of programs) {
    const normalizedTitle = prog.title.toLowerCase().trim()

    // Try exact match first, then fuzzy
    let existing = existingMap.get(normalizedTitle)
    if (!existing) {
      // Try matching without parenthetical suffixes
      const cleanTitle = normalizedTitle.replace(/\s*\(.*?\)\s*/g, '').trim()
      existing = Array.from(existingMap.values()).find(p => {
        if (!p) return false
        const dbClean = p.name.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').trim()
        return dbClean === cleanTitle ||
          dbClean.includes(cleanTitle) ||
          cleanTitle.includes(dbClean)
      }) || undefined
    }

    if (existing) {
      // Update existing program with new data
      stats.matched++
      const updates: Record<string, any> = {}

      if (!existing.description && prog.description) {
        updates.description = prog.description
        stats.descriptions++
      }
      if (!existing.duration_months && prog.durationMonths) {
        updates.duration_months = prog.durationMonths
        stats.durations++
      }
      if (!existing.format && prog.delivery) {
        const fmt = mapFormat(prog.delivery)
        if (fmt) updates.format = fmt
      }

      if (applyMode && Object.keys(updates).length > 0) {
        updates.last_verified_at = new Date().toISOString()
        await supabase.from('programs').update(updates).eq('id', existing.id)
        stats.updated++
      }
    } else {
      // Create new program
      const degreeType = mapCredential(prog.credential)
      const level = mapLevel(prog.credential)
      const levelId = levelMap.get(level)
      if (!levelId) continue

      const slug = prog.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 100)

      const programData: Record<string, any> = {
        school_id: schoolId,
        level_id: levelId,
        name: prog.title,
        slug: `${slug}-${prog.collegeCode.toLowerCase()}`,
        degree_type: degreeType,
        data_source: 'scraped',
        is_published: true,
        last_verified_at: new Date().toISOString(),
      }
      if (prog.description) programData.description = prog.description
      if (prog.durationMonths) programData.duration_months = prog.durationMonths
      if (prog.durationSemesters) programData.duration_semesters = Math.round(prog.durationSemesters)
      if (prog.delivery) {
        const fmt = mapFormat(prog.delivery)
        if (fmt) programData.format = fmt
      }
      if (prog.collegeUrl) programData.admissions_url = prog.collegeUrl

      if (applyMode) {
        const { error } = await supabase.from('programs').upsert(programData, {
          onConflict: 'school_id,slug',
        })
        if (!error) {
          stats.created++
          if (prog.description) stats.descriptions++
          if (prog.durationMonths) stats.durations++
        }
      } else {
        stats.created++
        if (prog.description) stats.descriptions++
        if (prog.durationMonths) stats.durations++
      }
    }
  }

  return stats
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('🔍 ScholarPath — Aggregator API Import\n')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  if (schoolFilter) console.log(`  School: ${schoolFilter}`)
  console.log(`  Max per college: ${maxPerCollege}`)
  console.log('============================================================\n')

  // Load program levels
  const { data: levels } = await supabase.from('program_levels').select('id, name')
  const levelMap = new Map<string, string>()
  for (const l of levels || []) {
    levelMap.set(l.name.toLowerCase(), l.id)
  }

  // Load schools
  const { data: schools } = await supabase.from('schools').select('id, name')
  const schoolMap = new Map<string, string>()
  for (const s of schools || []) {
    schoolMap.set(s.name.toLowerCase(), s.id)
  }

  // Get unique college names from Algolia
  const colleges = Object.entries(COLLEGE_NAME_MAP)
    .filter(([, dbName]) => !schoolFilter || dbName.toLowerCase().includes(schoolFilter.toLowerCase()))

  let totalStats = { matched: 0, created: 0, updated: 0, durations: 0, descriptions: 0 }
  let totalUniquePrograms = 0

  for (const [algoliaName, dbName] of colleges) {
    const schoolId = schoolMap.get(dbName.toLowerCase())
    if (!schoolId) {
      console.log(`⚠️  ${dbName} not found in DB — skipping`)
      continue
    }

    process.stdout.write(`📋 ${dbName}`)

    // Fetch all programs for this college from Algolia
    const allHits: AlgoliaHit[] = []
    let page = 0
    let nbPages = 1

    while (page < nbPages) {
      const result = await queryAlgolia(
        '',
        `NOT IsTestCollege:true AND CollegeName:"${algoliaName}"`,
        1000,
        page,
      )
      allHits.push(...result.hits)
      nbPages = result.nbPages
      page++
    }

    // Deduplicate intakes → unique programs
    const programs = deduplicatePrograms(allHits).slice(0, maxPerCollege)
    totalUniquePrograms += programs.length

    console.log(` — ${allHits.length} intakes → ${programs.length} unique programs`)

    const withDesc = programs.filter(p => p.description).length
    const withDuration = programs.filter(p => p.durationMonths).length
    console.log(`  Data: ${withDesc} descriptions, ${withDuration} durations`)

    // Match and upsert
    const stats = await processCollege(dbName, programs, schoolId, levelMap)
    console.log(`  → ${stats.matched} matched, ${stats.created} new, ${stats.updated} updated, ${stats.durations} durations, ${stats.descriptions} descriptions`)

    totalStats.matched += stats.matched
    totalStats.created += stats.created
    totalStats.updated += stats.updated
    totalStats.durations += stats.durations
    totalStats.descriptions += stats.descriptions
  }

  console.log('\n============================================================')
  console.log('📊 Summary:')
  console.log(`  Unique programs from Algolia: ${totalUniquePrograms}`)
  console.log(`  Matched to existing DB: ${totalStats.matched}`)
  console.log(`  New programs: ${totalStats.created}`)
  console.log(`  Updated: ${totalStats.updated}`)
  console.log(`  Descriptions added: ${totalStats.descriptions}`)
  console.log(`  Durations added: ${totalStats.durations}`)

  if (!applyMode) {
    console.log('\n💡 Run with --apply to write to Supabase.')
  }
}

main().catch(console.error)
