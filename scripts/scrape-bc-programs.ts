#!/usr/bin/env tsx

/**
 * Scrape EducationPlannerBC for structured program data.
 *
 * Uses Next.js _next/data JSON endpoints — no browser needed for program
 * details. Gets tuition, admission requirements, duration, credentials,
 * and descriptions for every program at every BC public institution.
 *
 * Usage:
 *   npx tsx scripts/scrape-bc-programs.ts                          # dry-run
 *   npx tsx scripts/scrape-bc-programs.ts --apply                  # write to Supabase
 *   npx tsx scripts/scrape-bc-programs.ts --school "BCIT"          # single school
 *   npx tsx scripts/scrape-bc-programs.ts --max 20                 # limit per school
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { chromium } from 'playwright'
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
const maxPerSchool = parseInt(getArg('--max') || '500', 10)

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// BC institution configs
// ---------------------------------------------------------------------------
interface BCInstitution {
  slug: string
  id: string
  name: string
  dbName: string // Name in our Supabase schools table
}

const BC_INSTITUTIONS: BCInstitution[] = [
  { slug: 'british-columbia-institute-of-technology', id: '5B7C9834-D996-4A2F-A947-8F713AD8019D', name: 'BCIT', dbName: 'British Columbia Institute of Technology' },
  { slug: 'camosun-college', id: '587482D5-F5F5-418A-9476-31C24C864958', name: 'Camosun College', dbName: 'Camosun College' },
  { slug: 'capilano-university', id: '25B97516-B4DE-4F58-A0F0-AA04FE3487FC', name: 'Capilano University', dbName: 'Capilano University' },
  { slug: 'coast-mountain-college', id: 'F5FBD3BD-7C2C-4A12-9951-A8E07A787EAE', name: 'Coast Mountain College', dbName: 'Coast Mountain College' },
  { slug: 'college-of-new-caledonia', id: 'E1DDD25D-7358-4BDE-9DFE-087296D7AD8D', name: 'College of New Caledonia', dbName: 'College of New Caledonia' },
  { slug: 'college-of-the-rockies', id: 'BBDE561E-7C33-459E-9228-D053B52BDF19', name: 'College of the Rockies', dbName: 'College of the Rockies' },
  { slug: 'douglas-college', id: 'F11BB76F-1540-4C02-8CD1-3E81D533C3A4', name: 'Douglas College', dbName: 'Douglas College' },
  { slug: 'emily-carr-university-of-art-and-design', id: 'B3FDF911-0056-49F3-BE88-4F371BD3D64F', name: 'Emily Carr', dbName: 'Emily Carr University of Art + Design' },
  { slug: 'justice-institutite-of-british-columbia', id: '09EFCCC5-3BC7-496B-A120-B8B21CD82691', name: 'JIBC', dbName: 'Justice Institute of BC' },
  { slug: 'kwantlen-polytechnic-university', id: '441050C1-8839-4AE9-9693-795E4E4FA875', name: 'KPU', dbName: 'Kwantlen Polytechnic University' },
  { slug: 'langara-college', id: '48ED5338-4D90-4A22-A97D-CB9659487689', name: 'Langara College', dbName: 'Langara College' },
  { slug: 'nicola-valley-institute-of-technology', id: 'F8E986E5-8870-402E-90FC-45ED9053FF69', name: 'NVIT', dbName: 'Nicola Valley Institute of Technology' },
  { slug: 'north-island-college', id: '5C929328-0FCA-455A-BF60-4E24782876E0', name: 'North Island College', dbName: 'North Island College' },
  { slug: 'northern-lights-college', id: 'BA6DA940-F10F-411B-858A-C3B567C7E769', name: 'Northern Lights College', dbName: 'Northern Lights College' },
  { slug: 'okanagan-college', id: '14E1A820-68DA-473F-AA59-5DAB39813952', name: 'Okanagan College', dbName: 'Okanagan College' },
  { slug: 'royal-roads-university', id: 'BD3CFCF3-826F-4538-9FC4-2138A003A9E2', name: 'Royal Roads', dbName: 'Royal Roads University' },
  { slug: 'selkirk-college', id: '732C29EA-3F8F-4000-9EA8-88FC296AF049', name: 'Selkirk College', dbName: 'Selkirk College' },
  { slug: 'simon-fraser-university', id: '155B49CF-5B64-4A39-A197-643A6A0762E0', name: 'SFU', dbName: 'Simon Fraser University' },
  { slug: 'thompson-rivers-university', id: '279CCE3F-3E9F-40FA-83B2-B43B456CABF0', name: 'TRU', dbName: 'Thompson Rivers University' },
  { slug: 'university-of-british-columbia', id: '539E2475-0215-44C3-A4D0-EA806CF9AB9F', name: 'UBC', dbName: 'University of British Columbia' },
  { slug: 'university-of-northern-british-columbia', id: 'C119CDC4-DE88-42AB-84FE-685E227D72C0', name: 'UNBC', dbName: 'University of Northern British Columbia' },
  { slug: 'university-of-victoria', id: '196EE363-A5A3-4C47-8FDB-2E8DA8DBE2E9', name: 'UVic', dbName: 'University of Victoria' },
  { slug: 'university-of-the-fraser-valley', id: '50447012-FBFD-45CA-BF81-BA110B7C3004', name: 'UFV', dbName: 'University of the Fraser Valley' },
  { slug: 'vancouver-community-college', id: '6C0E98F4-97D4-44BD-AF8A-E87B8FD48418', name: 'VCC', dbName: 'Vancouver Community College' },
  { slug: 'vancouver-island-university', id: '239AAB57-4C3D-4890-907A-1C7D0F52CA29', name: 'VIU', dbName: 'Vancouver Island University' },
]

// ---------------------------------------------------------------------------
// Step 1: Discover the _next/data build ID (changes on deployments)
// ---------------------------------------------------------------------------
async function discoverBuildId(): Promise<string> {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()

  let buildId = ''
  page.on('response', (resp) => {
    const url = resp.url()
    const match = url.match(/_next\/data\/([^/]+)\//)
    if (match && !buildId) buildId = match[1]
  })

  await page.goto('https://www.educationplannerbc.ca/search', {
    waitUntil: 'networkidle',
    timeout: 30000,
  })
  await page.waitForTimeout(2000)

  // Click on any institution to trigger a _next/data request
  if (!buildId) {
    try {
      const link = page.locator('a[href*="/institutions/"]').first()
      await link.click()
      await page.waitForTimeout(3000)
    } catch { /* ignore */ }
  }

  // Fallback: extract from page source
  if (!buildId) {
    const html = await page.content()
    const match = html.match(/"buildId":"([^"]+)"/)
    if (match) buildId = match[1]
  }

  await browser.close()

  if (!buildId) throw new Error('Could not discover _next/data build ID')
  return buildId
}

// ---------------------------------------------------------------------------
// Step 2: Get program slugs for an institution (via Playwright pagination)
// ---------------------------------------------------------------------------
async function getProgramSlugs(
  buildId: string,
  inst: BCInstitution,
): Promise<string[]> {
  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const slugs: string[] = []

  await page.goto(
    `https://www.educationplannerbc.ca/institutions/${inst.slug}/${inst.id}`,
    { waitUntil: 'networkidle', timeout: 30000 },
  )
  await page.waitForTimeout(2000)

  // Click "Program search" to expand
  try {
    await page.locator('button:has-text("Program search")').first().click()
    await page.waitForTimeout(2000)
  } catch { /* might already be expanded */ }

  // Collect program links from all pages
  let pageNum = 1
  while (true) {
    const links = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('a[href*="/programs/"]'))
        .map(a => {
          const match = (a as HTMLAnchorElement).href.match(/\/programs\/([^/?#]+)/)
          return match ? match[1] : null
        })
        .filter(Boolean) as string[]
    })

    slugs.push(...links)

    // Try to go to next page
    const nextBtn = page.locator(`button:has-text("${pageNum + 1}")`).first()
    try {
      if (await nextBtn.isVisible({ timeout: 2000 })) {
        await nextBtn.click()
        await page.waitForTimeout(2000)
        pageNum++
      } else {
        break
      }
    } catch {
      break
    }

    if (slugs.length >= maxPerSchool) break
  }

  await browser.close()
  return [...new Set(slugs)].slice(0, maxPerSchool)
}

// ---------------------------------------------------------------------------
// Step 3: Fetch program detail via _next/data JSON
// ---------------------------------------------------------------------------
interface BCProgram {
  name: string
  description: string
  credential: string
  duration: string
  durationMonths: number | null
  tuitionDomestic: number | null
  tuitionInternational: number | null
  tuitionNotes: string
  requirements: string
  englishReqs: string
  url: string
}

async function fetchProgramDetail(
  buildId: string,
  inst: BCInstitution,
  programSlug: string,
): Promise<BCProgram | null> {
  const url = `https://www.educationplannerbc.ca/_next/data/${buildId}/institutions/${inst.slug}/${inst.id}/programs/${programSlug}.json?slug=${inst.slug}&slug=${inst.id}&slug=programs&slug=${programSlug}`

  try {
    const resp = await fetch(url)
    if (!resp.ok) return null
    const data = await resp.json()

    const queries = data?.pageProps?.dehydratedState?.queries || []
    const queryMap = new Map<string, any>()
    for (const q of queries) {
      const key = Array.isArray(q.queryKey) ? q.queryKey[0] : q.queryKey
      queryMap.set(key, q.state?.data)
    }

    // Extract from 'occupations' query (has the richest data)
    const occ = queryMap.get('occupations') || {}
    const name = occ.name || ''
    const description = occ.description || ''
    const duration = occ.duration || ''

    // Parse duration to months — duration can be "57 weeks", "2 years", "2 courses", etc.
    // Also check 'length' field which has structured data like [{code: "1 - 2 Years"}]
    let durationMonths: number | null = null
    const durationTexts = [duration]
    const lengths = occ.length || []
    for (const l of lengths) {
      if (l.code) durationTexts.push(l.code)
    }
    for (const dt of durationTexts) {
      if (durationMonths) break
      // "2 - 3 years" → lower bound
      const rangeYearMatch = dt.match(/(\d+)\s*-\s*(\d+)\s*year/i)
      if (rangeYearMatch) { durationMonths = parseInt(rangeYearMatch[1]) * 12; break }
      const yearMatch = dt.match(/(\d+(?:\.\d+)?)\s*year/i)
      if (yearMatch) { durationMonths = Math.round(parseFloat(yearMatch[1]) * 12); break }
      const monthMatch = dt.match(/(\d+)\s*month/i)
      if (monthMatch) { durationMonths = parseInt(monthMatch[1]); break }
      const weekMatch = dt.match(/(\d+)\s*week/i)
      if (weekMatch) { durationMonths = Math.max(1, Math.round(parseInt(weekMatch[1]) / 4.33)); break }
      const semMatch = dt.match(/(\d+)\s*semester/i)
      if (semMatch) { durationMonths = parseInt(semMatch[1]) * 4; break }
    }

    // Extract credential — check occupations.credential first, then program-credentials
    const occCreds = occ.credential || []
    const queryCreds = queryMap.get('program-credentials') || []
    const credential = occCreds[0]?.credentialTypeDescription || queryCreds[0]?.credentialTypeDescription || ''

    // Extract tuition from costs
    let tuitionDomestic: number | null = null
    let tuitionInternational: number | null = null
    let tuitionNotes = ''

    const costs = occ.costs || []
    for (const costGroup of costs) {
      const group = costGroup.costGroupCode || ''
      for (const ct of costGroup.costTypes || []) {
        if (ct.CostTypeCode === 'Tuition Fees' && ct.value) {
          const amounts = ct.value.match(/\$[\d,]+(?:\.\d{2})?/g) || []
          const parsed = amounts.map((a: string) => parseFloat(a.replace(/[$,]/g, '')))
            .filter((n: number) => n > 100 && n < 200000)

          if (group === 'Domestic' && parsed.length > 0) {
            tuitionDomestic = parsed[0]
          } else if (group === 'International' && parsed.length > 0) {
            tuitionInternational = parsed[0]
          } else if (group === 'Generic' && parsed.length > 0) {
            // Generic — try to determine domestic vs international from text
            if (ct.value.toLowerCase().includes('domestic') && ct.value.toLowerCase().includes('international')) {
              tuitionDomestic = parsed[0]
              if (parsed.length > 1) tuitionInternational = parsed[1]
            } else {
              tuitionDomestic = parsed[0]
            }
          }
          if (ct.value && !tuitionNotes) tuitionNotes = ct.value
        }
      }
    }

    // Extract admission requirements
    const reqs = occ.programAdmissionRequirements || queryMap.get('prog-admission-req') || []
    const reqTexts = reqs
      .map((r: any) => r.content || '')
      .filter((t: string) => t.length > 10)
    const requirements = reqTexts.join('\n\n').replace(/\*\*/g, '').slice(0, 2000)

    // Extract institution-level English requirements
    const englishReqs = occ.institutionAdmissionRequirements || ''

    const programUrl = `https://www.educationplannerbc.ca/institutions/${inst.slug}/${inst.id}/programs/${programSlug}`

    return {
      name,
      description,
      credential,
      duration,
      durationMonths: durationMonths && durationMonths > 0 ? durationMonths : null,
      tuitionDomestic,
      tuitionInternational,
      tuitionNotes,
      requirements,
      englishReqs,
      url: programUrl,
    }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Step 4: Map credential to degree_type and level
// ---------------------------------------------------------------------------
function mapCredential(cred: string): string {
  const c = cred.toLowerCase()
  if (c.includes("master")) return "Master's"
  if (c.includes("bachelor")) return "Bachelor's"
  if (c.includes("post-degree") || c.includes("post-baccalaureate")) return "Postgraduate Certificate"
  if (c.includes("advanced diploma")) return "Advanced Diploma"
  if (c.includes("diploma")) return "Diploma"
  if (c.includes("associate degree")) return "Associate Degree"
  if (c.includes("certificate")) return "Certificate"
  if (c.includes("degree")) return "Bachelor's"
  if (c.includes("apprenticeship")) return "Apprenticeship"
  return cred || 'Certificate'
}

function mapLevel(cred: string): string {
  const c = cred.toLowerCase()
  if (c.includes("master") || c.includes("post-degree") || c.includes("post-baccalaureate")) return "graduate"
  return "undergraduate"
}

function mapFormat(text: string): string | null {
  const t = text.toLowerCase()
  if (t.includes('online')) return 'online'
  if (t.includes('part-time') || t.includes('part time')) return 'part-time'
  if (t.includes('full-time') || t.includes('full time')) return 'full-time'
  return null
}

// ---------------------------------------------------------------------------
// Step 5: Parse GPA from requirements text
// ---------------------------------------------------------------------------
function parseGpa(text: string): number | null {
  const pctMatch = text.match(/(?:minimum|min|at least|average of)\s*(\d{2,3})%/i)
  if (pctMatch) {
    const pct = parseInt(pctMatch[1])
    if (pct >= 90) return 4.0
    if (pct >= 85) return 3.7
    if (pct >= 80) return 3.5
    if (pct >= 77) return 3.3
    if (pct >= 73) return 3.0
    if (pct >= 70) return 2.7
    if (pct >= 67) return 2.3
    if (pct >= 65) return 2.0
    if (pct >= 60) return 2.0
    if (pct >= 50) return 1.3
    return 1.0
  }
  const gpaMatch = text.match(/(?:GPA|grade point average)\s*(?:of\s+)?(\d\.\d+)/i)
  if (gpaMatch) return parseFloat(gpaMatch[1])
  return null
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('🏔️  ScholarPath — BC Programs Import (EducationPlannerBC)\n')
  console.log(`  MODE: ${applyMode ? 'APPLY' : 'DRY-RUN'}`)
  if (schoolFilter) console.log(`  School: ${schoolFilter}`)
  console.log(`  Max per school: ${maxPerSchool}`)
  console.log('============================================================\n')

  // Discover build ID
  process.stdout.write('Discovering _next/data build ID... ')
  const buildId = await discoverBuildId()
  console.log(buildId)

  // Load DB data
  const { data: schools } = await supabase.from('schools').select('id, name')
  const { data: levels } = await supabase.from('program_levels').select('id, name')
  const schoolMap = new Map<string, string>()
  for (const s of schools || []) schoolMap.set(s.name.toLowerCase(), s.id)
  const levelMap = new Map<string, string>()
  for (const l of levels || []) levelMap.set(l.name.toLowerCase(), l.id)

  const institutions = BC_INSTITUTIONS.filter(inst =>
    !schoolFilter || inst.name.toLowerCase().includes(schoolFilter.toLowerCase()) ||
    inst.dbName.toLowerCase().includes(schoolFilter.toLowerCase())
  )

  let totalStats = { programs: 0, tuition: 0, requirements: 0, duration: 0, descriptions: 0, matched: 0, created: 0 }

  for (const inst of institutions) {
    const schoolId = schoolMap.get(inst.dbName.toLowerCase())
    if (!schoolId) {
      // Try fuzzy match
      const match = Array.from(schoolMap.entries()).find(([name]) =>
        name.includes(inst.dbName.toLowerCase()) || inst.dbName.toLowerCase().includes(name)
      )
      if (!match) {
        console.log(`⚠️  ${inst.dbName} not found in DB — skipping`)
        continue
      }
    }
    const sid = schoolId || Array.from(schoolMap.entries()).find(([name]) =>
      name.includes(inst.dbName.toLowerCase()) || inst.dbName.toLowerCase().includes(name)
    )?.[1]
    if (!sid) continue

    process.stdout.write(`📋 ${inst.name}`)

    // Get program slugs via Playwright
    const programSlugs = await getProgramSlugs(buildId, inst)
    console.log(` — ${programSlugs.length} programs found`)

    // Get existing programs for matching
    const { data: existingPrograms } = await supabase
      .from('programs')
      .select('id, name, slug, description, duration_months')
      .eq('school_id', sid)
    const existingMap = new Map<string, any>()
    for (const p of existingPrograms || []) {
      existingMap.set(p.name.toLowerCase().trim(), p)
    }

    let schoolStats = { tuition: 0, requirements: 0, duration: 0, descriptions: 0 }

    for (const progSlug of programSlugs) {
      const prog = await fetchProgramDetail(buildId, inst, progSlug)
      if (!prog || !prog.name) {
        process.stdout.write('x')
        continue
      }

      totalStats.programs++
      const hasTuition = prog.tuitionDomestic || prog.tuitionInternational
      const hasReqs = prog.requirements.length > 20
      const hasDuration = prog.durationMonths !== null
      const hasDesc = prog.description.length > 30

      if (hasTuition) schoolStats.tuition++
      if (hasReqs) schoolStats.requirements++
      if (hasDuration) schoolStats.duration++
      if (hasDesc) schoolStats.descriptions++

      if (!applyMode) {
        process.stdout.write('.')
        continue
      }

      // Match to existing program or create new
      const normalizedName = prog.name.toLowerCase().trim()
      let existing = existingMap.get(normalizedName)
      if (!existing) {
        const cleanName = normalizedName.replace(/\s*\(.*?\)\s*/g, '').trim()
        existing = Array.from(existingMap.values()).find((p: any) => {
          const dbClean = p.name.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').trim()
          return dbClean === cleanName || dbClean.includes(cleanName) || cleanName.includes(dbClean)
        })
      }

      if (existing) {
        totalStats.matched++
        // Update missing fields
        const updates: Record<string, any> = {}
        if (!existing.description && hasDesc) updates.description = prog.description
        if (!existing.duration_months && hasDuration) updates.duration_months = prog.durationMonths

        if (Object.keys(updates).length > 0) {
          await supabase.from('programs').update(updates).eq('id', existing.id)
        }

        // Upsert tuition
        if (hasTuition) {
          const { error } = await supabase.from('tuition').upsert({
            program_id: existing.id,
            total_tuition: prog.tuitionDomestic || prog.tuitionInternational,
            currency: 'CAD',
            academic_year: '2025-2026',
            per_semester_note: prog.tuitionNotes || null,
            source_url: prog.url,
            last_verified_at: new Date().toISOString(),
          }, { onConflict: 'program_id' })
          if (!error) totalStats.tuition++
        }

        // Upsert requirements
        if (hasReqs) {
          const gpa = parseGpa(prog.requirements)
          const allReqText = [prog.requirements, prog.englishReqs].filter(Boolean).join('\n\n')
          const hasEnglish = /(?:IELTS|TOEFL|Duolingo|CELPIP|PTE)/i.test(allReqText)
          const englishTests = []
          if (/IELTS/i.test(allReqText)) englishTests.push('IELTS')
          if (/TOEFL/i.test(allReqText)) englishTests.push('TOEFL')
          if (/Duolingo/i.test(allReqText)) englishTests.push('Duolingo')
          if (/PTE/i.test(allReqText)) englishTests.push('PTE')

          const reqData: Record<string, any> = {
            program_id: existing.id,
            other_requirements: prog.requirements.slice(0, 2000),
            last_verified_at: new Date().toISOString(),
          }
          if (gpa) reqData.gpa_minimum = gpa
          if (hasEnglish) {
            reqData.english_test_required = 'required'
            reqData.english_test_types = englishTests.join(', ')
          }

          const { error } = await supabase.from('admission_requirements')
            .upsert(reqData, { onConflict: 'program_id' })
          if (!error) totalStats.requirements++
        }

        if (hasDuration) totalStats.duration++
        if (hasDesc) totalStats.descriptions++
      } else {
        // Create new program
        const degreeType = mapCredential(prog.credential)
        const level = mapLevel(prog.credential)
        const levelId = levelMap.get(level)
        if (!levelId) { process.stdout.write('-'); continue }

        const slug = prog.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 100)

        const programData: Record<string, any> = {
          school_id: sid,
          level_id: levelId,
          name: prog.name,
          slug: `${slug}-epbc`,
          degree_type: degreeType,
          data_source: 'scraped',
          is_published: true,
          admissions_url: prog.url,
          last_verified_at: new Date().toISOString(),
        }
        if (hasDesc) programData.description = prog.description
        if (hasDuration) programData.duration_months = prog.durationMonths
        const fmt = mapFormat(prog.name)
        if (fmt) programData.format = fmt

        const { data: inserted, error } = await supabase.from('programs')
          .upsert(programData, { onConflict: 'school_id,slug' })
          .select('id')
          .single()

        if (!error && inserted) {
          totalStats.created++
          if (hasDesc) totalStats.descriptions++
          if (hasDuration) totalStats.duration++

          // Insert tuition for new program
          if (hasTuition) {
            await supabase.from('tuition').upsert({
              program_id: inserted.id,
              total_tuition: prog.tuitionDomestic || prog.tuitionInternational,
              currency: 'CAD',
              academic_year: '2025-2026',
              per_semester_note: prog.tuitionNotes || null,
              source_url: prog.url,
              last_verified_at: new Date().toISOString(),
            }, { onConflict: 'program_id' })
            totalStats.tuition++
          }

          // Insert requirements for new program
          if (hasReqs) {
            const gpa = parseGpa(prog.requirements)
            const reqData: Record<string, any> = {
              program_id: inserted.id,
              other_requirements: prog.requirements.slice(0, 2000),
              last_verified_at: new Date().toISOString(),
            }
            if (gpa) reqData.gpa_minimum = gpa
            await supabase.from('admission_requirements')
              .upsert(reqData, { onConflict: 'program_id' })
            totalStats.requirements++
          }
        }
      }

      process.stdout.write('.')
      await sleep(200) // Be polite
    }

    console.log(`\n  → ${schoolStats.tuition} tuition, ${schoolStats.requirements} reqs, ${schoolStats.duration} duration, ${schoolStats.descriptions} desc`)
  }

  console.log('\n============================================================')
  console.log('📊 Summary:')
  console.log(`  Programs processed: ${totalStats.programs}`)
  console.log(`  Matched existing: ${totalStats.matched}`)
  console.log(`  New programs: ${totalStats.created}`)
  console.log(`  Tuition: ${totalStats.tuition}`)
  console.log(`  Requirements: ${totalStats.requirements}`)
  console.log(`  Duration: ${totalStats.duration}`)
  console.log(`  Descriptions: ${totalStats.descriptions}`)

  if (!applyMode) {
    console.log('\n💡 Run with --apply to write to Supabase.')
  }
}

main().catch(console.error)
