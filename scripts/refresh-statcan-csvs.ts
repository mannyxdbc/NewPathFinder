#!/usr/bin/env tsx

/**
 * Refresh Statistics Canada tuition CSV files
 * Downloads the latest data from StatCan and extracts to /data/
 *
 * Sources:
 *   Table 37-10-0003-01 — Undergraduate tuition fees by field of study
 *   Table 37-10-0004-01 — Graduate tuition fees by field of study
 *
 * Run: npx tsx scripts/refresh-statcan-csvs.ts
 */

import https from 'https'
import fs from 'fs'
import path from 'path'
import { execSync } from 'child_process'

const DATA_DIR = path.join(process.cwd(), 'data')

const TABLES = [
  {
    id: '37100003',
    label: 'Undergraduate tuition (37-10-0003-01)',
    url: 'https://www150.statcan.gc.ca/t1/tbl1/en/dtbl!37100003/download/37100003.zip',
    csv: '37100003.csv',
  },
  {
    id: '37100004',
    label: 'Graduate tuition (37-10-0004-01)',
    url: 'https://www150.statcan.gc.ca/t1/tbl1/en/dtbl!37100004/download/37100004.zip',
    csv: '37100004.csv',
  },
]

function downloadFile(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest)
    let redirected = false

    function get(targetUrl: string) {
      https.get(targetUrl, (res) => {
        // Follow redirects
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          if (!redirected) {
            redirected = true
            get(res.headers.location)
          }
          return
        }

        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${targetUrl}`))
          return
        }

        res.pipe(file)
        file.on('finish', () => {
          file.close()
          resolve()
        })
      }).on('error', (err) => {
        fs.unlink(dest, () => {})
        reject(err)
      })
    }

    get(url)
  })
}

async function refreshTable(table: typeof TABLES[0]) {
  const zipPath = path.join(DATA_DIR, `${table.id}.zip`)
  const csvPath = path.join(DATA_DIR, table.csv)

  console.log(`\n📥 Downloading ${table.label}...`)

  // Check if existing CSV is recent (< 30 days old)
  if (fs.existsSync(csvPath)) {
    const stats = fs.statSync(csvPath)
    const ageMs = Date.now() - stats.mtimeMs
    const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24))
    if (ageDays < 30) {
      console.log(`   ⏭️  Skipping — existing file is ${ageDays} day(s) old (< 30 days)`)
      console.log(`   Use --force to override`)
      return
    }
    console.log(`   ⚠️  Existing file is ${ageDays} day(s) old — refreshing`)
  }

  try {
    await downloadFile(table.url, zipPath)
    console.log(`   ✓ Downloaded ${table.id}.zip`)
  } catch (err: any) {
    console.error(`   ❌ Download failed: ${err.message}`)
    console.error(`   Download manually from: ${table.url}`)
    return
  }

  // Extract CSV from ZIP
  try {
    execSync(`unzip -o "${zipPath}" "${table.csv}" -d "${DATA_DIR}"`, { stdio: 'pipe' })
    fs.unlinkSync(zipPath)
    console.log(`   ✓ Extracted ${table.csv}`)

    const stats = fs.statSync(csvPath)
    const sizeMb = (stats.size / 1024 / 1024).toFixed(1)
    console.log(`   ✓ File size: ${sizeMb} MB`)
  } catch (err: any) {
    console.error(`   ❌ Extraction failed: ${err.message}`)
    console.error(`   Ensure 'unzip' is installed (brew install unzip)')`)
    // Clean up partial zip
    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath)
  }
}

async function main() {
  const force = process.argv.includes('--force')

  console.log('🍁 Statistics Canada CSV Refresh')
  console.log('='.repeat(50))

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    console.log(`✓ Created data/ directory`)
  }

  if (force) {
    console.log('⚠️  --force flag set: bypassing age check\n')
    // Remove existing files so age check is skipped
    for (const table of TABLES) {
      const csvPath = path.join(DATA_DIR, table.csv)
      if (fs.existsSync(csvPath)) fs.unlinkSync(csvPath)
    }
  }

  for (const table of TABLES) {
    await refreshTable(table)
  }

  console.log('\n' + '='.repeat(50))
  console.log('✅ Done. Run import:canada:csv to reimport with fresh data.')
}

main().catch(console.error)
