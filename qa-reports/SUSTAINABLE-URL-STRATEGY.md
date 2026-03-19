# Sustainable URL Management Strategy

## Problem Analysis

### Current Situation:
- **165 programs** have URLs (manual additions + automated scraping)
- **835 programs** still need URLs
- Multiple data sources: manual CSVs, directory scraping, existing scrapers

### The Challenge:
We need a strategy that:
1. ✅ Preserves manually-added URLs (business schools)
2. ✅ Adds URLs to programs that don't have them
3. ✅ Works automatically for future imports
4. ✅ Doesn't create duplicates or data conflicts

---

## Recommended Solution: 3-Tier Approach

### Tier 1: Manual Override (Highest Priority)
**For:** Business schools, special programs, complex URLs
**Method:** CSV import with `import:urls`
**Preservation:** NEVER overwrite these URLs

```csv
# data/manual-urls.csv - These are sacred, never overwrite
University of Toronto - Rotman,MBA,https://rotman.utoronto.ca/mba
```

### Tier 2: Scraper-Captured URLs (Medium Priority)
**For:** Bulk imports from BC/Ontario universities
**Method:** Update scrapers to capture URLs during import
**Preservation:** Only overwrite if URL pattern improves

```typescript
// In scraper: Capture URL at source
{
  name: programName,
  admissions_url: programUrl,  // ← Captured during scraping
  // ... other fields
}
```

### Tier 3: Intelligent Discovery (Lowest Priority)
**For:** Fill gaps, one-off additions
**Method:** Search-based URL finding
**Preservation:** Only add if no URL exists

```bash
# Only updates programs WHERE admissions_url IS NULL
npm run find:urls 100
```

---

## Implementation Plan

### Phase 1: Protect Existing URLs ✅ (10 minutes)
Create a "protected URLs" table to prevent overwrites:

```sql
-- Create table to track manually-added URLs
CREATE TABLE protected_urls (
  program_id UUID PRIMARY KEY REFERENCES programs(id),
  url TEXT NOT NULL,
  source TEXT NOT NULL, -- 'manual', 'business-school', etc.
  added_at TIMESTAMP DEFAULT NOW()
);

-- Mark current business school URLs as protected
INSERT INTO protected_urls (program_id, url, source)
SELECT id, admissions_url, 'business-school'
FROM programs
WHERE admissions_url IS NOT NULL
AND schools.name IN ('Rotman', 'Sauder', 'Schulich', 'Ivey', 'Smith', ...);
```

### Phase 2: Update Scrapers with URL Capture ✅ (1-2 hours)
Modify existing scrapers to capture URLs:

**File: `lib/scrapers/bc-universities.ts`**
```typescript
// BEFORE:
const program = {
  name: programName,
  degree_type: degreeType,
  // ... other fields
}

// AFTER:
const programUrl = $(link).attr('href')
const fullUrl = programUrl?.startsWith('http')
  ? programUrl
  : `https://school.ca${programUrl}`

const program = {
  name: programName,
  degree_type: degreeType,
  admissions_url: fullUrl,  // ← ADDED
  // ... other fields
}
```

Apply to:
- ✅ `bc-universities.ts` (UBC, SFU, UVic scrapers)
- ✅ `ontario-universities.ts` (UofT, McMaster, etc.)
- ✅ `canada-universities.ts` (if exists)

### Phase 3: Safe Re-Import Strategy ✅ (30 minutes)

Create a **safe import mode** that respects existing URLs:

```typescript
// scripts/safe-reimport.ts
async function safeImport(programs: Program[]) {
  for (const program of programs) {
    // Check if program exists
    const { data: existing } = await supabase
      .from('programs')
      .select('id, admissions_url')
      .eq('slug', program.slug)
      .single()

    if (existing) {
      // Program exists
      if (!existing.admissions_url && program.admissions_url) {
        // Add URL only if missing
        await supabase
          .from('programs')
          .update({ admissions_url: program.admissions_url })
          .eq('id', existing.id)
        console.log(`✅ Added URL to existing program: ${program.name}`)
      } else if (existing.admissions_url) {
        console.log(`⏭️  Skipped (has URL): ${program.name}`)
      }
    } else {
      // New program - insert with URL
      await supabase.from('programs').insert(program)
      console.log(`✨ Created new program: ${program.name}`)
    }
  }
}
```

---

## Decision Matrix: Which Method When?

| Scenario | Method | Reason |
|----------|--------|--------|
| Adding 1-50 known URLs | CSV Import | Fast, precise |
| Adding 100+ from one school | Update scraper | One-time effort, ongoing benefit |
| Finding URLs for misc programs | Intelligent finder | Automated, low effort |
| New school/data source | Write new scraper | Reusable infrastructure |
| Re-importing existing data | Safe re-import | Preserves manual work |

---

## Maintenance Workflow

### For New Programs (Going Forward):
1. Update scraper to capture URL
2. Run import
3. URLs automatically populated ✅

### For Existing Programs (Now):
1. Use CSV for high-value programs (business schools) ✅ Done
2. Use intelligent finder for bulk additions
3. Update scrapers for sustainability
4. Re-import with safe mode

---

## Risk Mitigation

### Before Any Re-Import:
```bash
# 1. Backup current URL data
npm run backup:urls

# 2. Export existing URLs to CSV
npm run export:urls > backup-urls.csv

# 3. Run re-import in dry-run mode
npm run reimport:bc --dry-run

# 4. Verify no data loss
npm run verify:urls --compare backup-urls.csv
```

### Recovery Plan:
If something goes wrong:
```bash
# Restore from backup
npm run restore:urls backup-urls.csv
```

---

## Recommended Next Steps

### Option A: Conservative (Safe, Incremental)
**Best for:** Preserving current work
1. ✅ Keep the 165 URLs we have
2. Create more CSVs for popular programs (100-200 URLs)
3. Use intelligent finder for the rest (500-600 URLs)
4. Update scrapers for **future** imports only
**Time:** 2-4 hours over next week
**Risk:** Low

### Option B: Aggressive (Fast, Comprehensive)
**Best for:** Getting to 80% coverage quickly
1. ✅ Backup all current URLs
2. Update BC/Ontario scrapers with URL capture
3. Run safe re-import (only add where missing)
4. Use CSV for any overwrites/conflicts
**Time:** 3-4 hours in one session
**Risk:** Medium (with proper backups: Low)

### Option C: Hybrid (Recommended)
**Best for:** Balance of speed and safety
1. ✅ Keep current 165 URLs as-is
2. Update scrapers with URL capture NOW
3. Run imports ONLY for schools we haven't imported yet
4. Use CSV/finder for the rest
**Time:** 2-3 hours
**Risk:** Very Low

---

## My Recommendation: Option C (Hybrid)

**Why:**
- ✅ Preserves all manual work (no data loss)
- ✅ Makes future imports sustainable
- ✅ Gets us to 400-500 URLs within a week
- ✅ Low risk, high reward

**Action Items:**
1. Update `bc-universities.ts` scraper (30 min)
2. Update `ontario-universities.ts` scraper (30 min)
3. Test on 1-2 schools (15 min)
4. Run imports for **new** schools only (1 hour)
5. Continue CSV/finder for gaps

**Expected Result:**
- Week 1: 400 programs with URLs (40% coverage)
- Week 2: 600 programs with URLs (60% coverage)
- Week 3: 800+ programs with URLs (80% coverage)

---

## Technical Implementation

Want me to:
1. ✅ Create the safe re-import script?
2. ✅ Update the BC universities scraper?
3. ✅ Create backup/restore utilities?
4. ✅ Set up URL protection system?

Let me know which approach you prefer and I'll implement it!
