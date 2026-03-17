import { createClient } from '@supabase/supabase-js'
import * as https from 'https'
import * as http from 'http'
import * as dotenv from 'dotenv'

// Load environment variables
dotenv.config({ path: '.env.local' })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing Supabase credentials in .env.local')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

interface LinkCheckResult {
  programId: string
  programName: string
  schoolName: string
  admissionsUrl: string | null
  admissionsStatus: 'OK' | 'DEAD' | 'REDIRECT' | 'MISSING' | 'ERROR'
  admissionsRedirect?: string
  statusCode?: number
}

async function checkUrl(url: string): Promise<{ status: string, redirect?: string, statusCode?: number }> {
  if (!url) return { status: 'MISSING' }

  return new Promise((resolve) => {
    try {
      const urlObj = new URL(url)
      const client = urlObj.protocol === 'https:' ? https : http

      const options = {
        method: 'HEAD',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        },
        timeout: 10000
      }

      const req = client.request(url, options, (res) => {
        const statusCode = res.statusCode || 0

        if (statusCode >= 200 && statusCode < 300) {
          resolve({ status: 'OK', statusCode })
        } else if (statusCode >= 300 && statusCode < 400) {
          const redirect = res.headers.location
          resolve({ status: 'REDIRECT', redirect: redirect || undefined, statusCode })
        } else if (statusCode === 404 || statusCode === 410) {
          resolve({ status: 'DEAD', statusCode })
        } else {
          resolve({ status: 'ERROR', statusCode })
        }
      })

      req.on('error', (err) => {
        console.error(`Error checking ${url}:`, err.message)
        resolve({ status: 'ERROR' })
      })

      req.on('timeout', () => {
        req.destroy()
        resolve({ status: 'ERROR' })
      })

      req.end()
    } catch (err) {
      resolve({ status: 'ERROR' })
    }
  })
}

async function verifyAllProgramLinks() {
  console.log('🔍 Fetching all programs from database...\n')

  const { data: programs, error } = await supabase
    .from('programs')
    .select('id, name, slug, admissions_url, schools(name)')
    .eq('is_published', true)

  if (error) {
    console.error('❌ Error fetching programs:', error)
    return
  }

  console.log(`✅ Found ${programs.length} programs\n`)
  console.log('⏳ Checking all links...\n')

  const results: LinkCheckResult[] = []
  let checked = 0

  for (const program of programs) {
    checked++
    if (checked % 50 === 0) {
      console.log(`Progress: ${checked}/${programs.length}...`)
    }

    const admissionsCheck = await checkUrl(program.admissions_url)

    results.push({
      programId: program.id,
      programName: program.name,
      schoolName: (program.schools as unknown as { name: string } | null)?.name || 'Unknown',
      admissionsUrl: program.admissions_url,
      admissionsStatus: admissionsCheck.status as any,
      admissionsRedirect: admissionsCheck.redirect,
      statusCode: admissionsCheck.statusCode
    })

    // Rate limit to avoid overwhelming servers
    await new Promise(resolve => setTimeout(resolve, 100))
  }

  console.log('\n📊 VERIFICATION RESULTS:\n')

  const deadAdmissions = results.filter(r => r.admissionsStatus === 'DEAD')
  const missingAdmissions = results.filter(r => r.admissionsStatus === 'MISSING')
  const errorAdmissions = results.filter(r => r.admissionsStatus === 'ERROR')

  console.log(`Total programs checked: ${results.length}`)
  console.log(`\n📍 Admissions URLs:`)
  console.log(`  ✅ OK: ${results.filter(r => r.admissionsStatus === 'OK').length}`)
  console.log(`  ❌ DEAD (404/410): ${deadAdmissions.length}`)
  console.log(`  🔗 REDIRECT: ${results.filter(r => r.admissionsStatus === 'REDIRECT').length}`)
  console.log(`  ⚠️  MISSING: ${missingAdmissions.length}`)
  console.log(`  💥 ERROR: ${errorAdmissions.length}`)

  // Show problematic programs
  console.log('\n\n🔴 PROGRAMS WITH ISSUES:\n')

  const problematic = results.filter(r =>
    r.admissionsStatus !== 'OK'
  )

  problematic.slice(0, 20).forEach(r => {
    console.log(`\n📌 ${r.schoolName} - ${r.programName}`)
    console.log(`   ID: ${r.programId}`)
    if (r.admissionsUrl) {
      console.log(`   Admissions: ${r.admissionsStatus} - ${r.admissionsUrl}`)
    } else {
      console.log(`   ⚠️  No admissions URL set`)
    }
  })

  if (problematic.length > 20) {
    console.log(`\n... and ${problematic.length - 20} more programs with issues`)
  }

  // Save full report to file
  const fs = require('fs')
  const reportPath = '/Users/mannyxu/Documents/Cursor/NewPathFinder/link-verification-report.json'
  fs.writeFileSync(reportPath, JSON.stringify(results, null, 2))
  console.log(`\n\n💾 Full report saved to: ${reportPath}`)
}

verifyAllProgramLinks().catch(console.error)
