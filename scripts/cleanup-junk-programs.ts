#!/usr/bin/env tsx

/**
 * Delete programs whose `name` is obvious DOM noise from the original
 * cheerio scrape — image alt text, page nav fragments, marketing taglines,
 * hero captions, etc.
 *
 * The original scraper grabbed any element that "looked program-like" from
 * the page DOM, which means we ended up with rows like:
 *   - "A student with buzzed hair in a blue turtleneck"
 *   - "silhouette of students crossing street"
 *   - "Two students work together on a transparent whiteboard"
 *   - "Get started with your thesis"
 *   - "uOGRADflix competition"
 *   - "Programs: Program Details"
 *   - "![Home"
 *   - "the faculty, school or institute"
 *
 * These are not real programs, they inflate the denominator on every
 * coverage metric, and the URLs they hold are useless for enrichment.
 *
 * Detection rules (must hit at least one):
 *   1. Name starts with a determiner + descriptive noun pattern characteristic
 *      of image alt text: "A <noun>", "The <noun is/has>", "<digit>+ <noun>",
 *      or contains "person/student/people" + "is/are/wearing/sitting/holding"
 *   2. Name contains common page-cruft phrases: "Get started", "Browse", "View",
 *      "Program List", "Program Details", "Find a program", "Back to Top",
 *      "competition", "submission", "showcase"
 *   3. Name starts with markdown/HTML noise: "!", "[", "<", "{", "(figure"
 *   4. Name starts with a lowercase letter (real program names are Title Case)
 *   5. Name contains "click here", "learn more", "apply now"
 *   6. Name is shorter than 4 chars or longer than 120 chars
 *   7. Name matches generic placeholder strings: "Programs", "Program", "Home", "Login"
 *
 * Conservative: a row only gets flagged if it matches a rule AND it does NOT
 * contain any of the strong "real program" markers (degree types, common
 * subject words). When in doubt, leave it.
 *
 * Usage:
 *   npx tsx scripts/cleanup-junk-programs.ts          # dry-run
 *   npx tsx scripts/cleanup-junk-programs.ts --apply  # delete rows
 */

import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })

import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
)

const applyMode = process.argv.includes('--apply')

// ---------------------------------------------------------------------------
// Strong "real program" markers — if present, NEVER delete the row
// ---------------------------------------------------------------------------
const STRONG_PROGRAM_MARKERS = /\b(bachelor|master|doctor|phd|ph\.d|dphil|mba|msc|ba|bsc|ma|llm|llb|jd|md|dds|dvm|certificate|diploma|associate|graduate certificate|honours|honors|degree|advanced diploma|post-?graduate)\b/i

// Common credible subjects — second-tier "real program" hint
const SUBJECT_WORDS = /\b(engineering|nursing|biology|chemistry|physics|mathematics|computer science|business administration|psychology|sociology|economics|education|architecture|accounting|finance|marketing|management|law|medicine|dentistry|pharmacy|kinesiology|culinary|plumbing|carpentry|welding|electrical|mechanical|aviation|paralegal|paramedic|hospitality|criminology)\b/i

// ---------------------------------------------------------------------------
// Junk patterns (must match at least one)
// ---------------------------------------------------------------------------
const JUNK_PATTERNS: Array<{ name: string; re: RegExp }> = [
  // Image alt text / hero captions
  { name: 'alt-text-A-noun', re: /^(A|An)\s+(student|person|man|woman|view|group|class|people|figure|teacher|professor|child|girl|boy|family|hand|close-up|shot|photo|picture)\b/i },
  { name: 'alt-text-N-students', re: /^\d+\s+(student|people|person|men|women|graduate|graduates|teacher|teachers|kid|kids|child|children|girl|boy)/i },
  { name: 'alt-text-action', re: /\b(is|are)\s+(sitting|standing|wearing|holding|using|smiling|writing|reading|working|crossing|walking|looking|presenting|playing|talking|hugging|carrying|pointing|laughing)\b/i },
  { name: 'alt-text-silhouette', re: /^(silhouette|view|close.?up|shot|photo|picture|portrait|illustration|drawing|sketch)\s+of\b/i },
  { name: 'alt-text-color-clothing', re: /\b(blue|red|green|yellow|black|white|purple|pink|orange|grey|gray)\s+(shirt|sweater|turtleneck|hoodie|jacket|hijab|turban|cap|hat|scarf|dress|coat|tie)\b/i },

  // Page navigation cruft
  { name: 'cruft-get-started', re: /^(Get\s+started|Getting\s+started|Begin|Start)\b/i },
  { name: 'cruft-browse', re: /^(Browse|View|Find|Search|Explore|Discover|Apply|Login|Log\s*in|Sign\s*up|Sign\s*in|Back\s+to)\b/i },
  { name: 'cruft-program-list', re: /^(Program\s*List|Program\s*Details|Programs?:?\s+Program|Programs?\s+overview|Find\s+a\s+program|Program\s+Finder|Areas\s+of\s+(interest|study))$/i },
  { name: 'cruft-our-programs', re: /^(Our|All|Most popular|Featured)\s+(programs?|courses?|degrees?)$/i },
  { name: 'cruft-competition', re: /\b(competition|hackathon|showcase|symposium|colloquium|conference|workshop\s+series|townhall|town hall|festival|gala|banquet)\b/i },
  { name: 'cruft-pdf-link', re: /\.(pdf|docx?|xlsx?|pptx?)$/i },
  { name: 'cruft-newsletter', re: /\b(newsletter|subscribe|follow us|click here|learn more|read more)\b/i },

  // Markdown / HTML noise
  { name: 'markdown-noise', re: /^[!\[\<\{\(]/ },
  { name: 'logo-or-image-token', re: /\b(logo|banner|hero(?:_| )image|thumbnail|favicon|icon)\b/i },

  // Generic placeholder strings (whole-name match only)
  { name: 'generic-placeholder', re: /^(Programs?|Home|Login|Menu|Page\s*\d*|Untitled|Default|TBD|TBA|N\/?A|null|undefined|the faculty[,]? school or institute|Show more)$/i },

  // Starts with lowercase letter — real program names are Title Case
  { name: 'lowercase-start', re: /^[a-z]/ },

  // Length anomalies. NOTE: too-long is intentionally excluded — Durham
  // College has ~50 real programs whose cheerio scrape concatenated the
  // program name with category breadcrumbs (e.g. "Architectural Technology
  // (Co-op option available)Architectural TechnologyEngineering & Technology,
  // Architecture..."). Those need a name de-mash script, not deletion.
  { name: 'too-short', re: /^.{1,2}$/ }, // 3-char names (MBA, BBA, BSc, JD) are valid
]

function isJunk(name: string): { junk: boolean; rule: string | null } {
  if (!name) return { junk: true, rule: 'empty' }
  const trimmed = name.trim()
  if (!trimmed) return { junk: true, rule: 'empty' }

  // Strong real-program marker overrides everything except length anomalies
  const hasStrongMarker = STRONG_PROGRAM_MARKERS.test(trimmed)
  const hasSubjectWord = SUBJECT_WORDS.test(trimmed)

  for (const p of JUNK_PATTERNS) {
    if (p.re.test(trimmed)) {
      // Length-based rules always apply (real program names are 4-120 chars)
      if (p.name === 'too-short' || p.name === 'too-long') {
        return { junk: true, rule: p.name }
      }
      // For other rules, only flag if the name does NOT contain a strong marker
      // OR a subject word (i.e. clearly a program reference inside).
      // Exception: image-alt-text patterns are strong enough to override even
      // a subject word ("A student in nursing" → still alt text).
      const isAltText = p.name.startsWith('alt-text')
      if (isAltText) return { junk: true, rule: p.name }
      if (!hasStrongMarker && !hasSubjectWord) return { junk: true, rule: p.name }
    }
  }
  return { junk: false, rule: null }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function fetchAll<T = any>(table: string, select: string): Promise<T[]> {
  const all: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await supabase.from(table).select(select).range(from, from + 999)
    if (error) throw error
    if (!data || data.length === 0) break
    all.push(...(data as any))
    if (data.length < 1000) break
    from += 1000
  }
  return all
}

async function main() {
  console.log('🧹 Cleanup junk program rows (DOM noise from original cheerio scrape)')
  console.log(`  MODE: ${applyMode ? 'APPLY (will DELETE rows)' : 'DRY-RUN'}`)
  console.log('============================================================\n')

  const schools = await fetchAll<{ id: string; name: string }>('schools', 'id, name')
  const sMap = new Map(schools.map(s => [s.id, s.name]))

  const programs = await fetchAll<{ id: string; name: string; school_id: string; admissions_url: string | null }>(
    'programs',
    'id, name, school_id, admissions_url',
  )
  console.log(`Total programs: ${programs.length}\n`)

  const flagged: Array<{ id: string; school: string; name: string; rule: string }> = []
  const ruleCounts = new Map<string, number>()
  const schoolCounts = new Map<string, number>()

  for (const p of programs) {
    const result = isJunk(p.name)
    if (result.junk && result.rule) {
      const sname = sMap.get(p.school_id) || 'Unknown'
      flagged.push({ id: p.id, school: sname, name: p.name, rule: result.rule })
      ruleCounts.set(result.rule, (ruleCounts.get(result.rule) || 0) + 1)
      schoolCounts.set(sname, (schoolCounts.get(sname) || 0) + 1)
    }
  }

  console.log(`Flagged: ${flagged.length} junk rows\n`)

  console.log('By rule:')
  ;[...ruleCounts.entries()].sort((a, b) => b[1] - a[1]).forEach(([r, n]) => {
    console.log(`  ${r.padEnd(28)} ${n}`)
  })

  console.log('\nBy school (top 20):')
  ;[...schoolCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).forEach(([s, n]) => {
    console.log(`  ${s.substring(0, 50).padEnd(52)} ${n}`)
  })

  console.log('\nExamples by rule (3 each):')
  for (const rule of ruleCounts.keys()) {
    console.log(`\n  [${rule}]`)
    flagged.filter(f => f.rule === rule).slice(0, 3).forEach(f => {
      console.log(`    [${f.school.substring(0, 25).padEnd(25)}] ${f.name.substring(0, 90)}`)
    })
  }

  if (applyMode) {
    console.log(`\n🗑  Deleting ${flagged.length} rows...`)
    let deleted = 0
    let errors = 0
    // Batch deletes 100 at a time
    for (let i = 0; i < flagged.length; i += 100) {
      const batch = flagged.slice(i, i + 100).map(f => f.id)
      const { error } = await supabase.from('programs').delete().in('id', batch)
      if (error) { errors++; console.log(`  ERR batch ${i}: ${error.message}`) }
      else deleted += batch.length
      process.stdout.write('.')
    }
    console.log(`\n✅ Deleted ${deleted} rows (${errors} errors)`)
  } else {
    console.log('\n💡 Dry-run. Re-run with --apply to delete.')
  }
}

main().catch(e => { console.error(e); process.exit(1) })
