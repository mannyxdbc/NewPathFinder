# Program Link Fix - Summary

## Problem
Out of 1,000 programs in the database, **941 programs (94.1%)** had missing or incorrect `admissions_url` links. When users clicked on program detail pages, the "Apply Now" and program links were dead or missing.

## Solution Implemented

### 1. Link Verification Script (`verify-program-links.ts`)
**What it does:**
- Checks all 1,000 programs in the database
- Tests each `admissions_url` by making HTTP HEAD requests
- Classifies URLs as: OK, DEAD (404), REDIRECT, MISSING, or ERROR
- Generates detailed report in JSON format

**Results:**
- ✅ OK: 57 programs (5.7%)
- ❌ DEAD: 0 programs
- 🔗 REDIRECT: 0 programs
- ⚠️  MISSING: 941 programs (94.1%)
- 💥 ERROR: 2 programs

**Run with:** `npm run verify:links`

### 2. Automated URL Discovery Script (`scrape-and-fix-urls.ts`)
**What it does:**
- Scrapes each university's official graduate program directory
- Extracts all program URLs from the directory listing
- Uses fuzzy matching to link database programs with scraped URLs
- Automatically updates the database with correct URLs

**Targeted Schools:**
1. University of Toronto
2. University of British Columbia
3. McGill University
4. Simon Fraser University
5. York University
6. University of Alberta
7. University of Calgary
8. McMaster University
9. University of Waterloo
10. Western University
11. Queen's University

**How it works:**
```
1. Visit: https://www.grad.ubc.ca/prospective-students/graduate-degree-programs
2. Extract: All <a> tags containing program links (200+ programs)
3. Match: "Master of Computer Science" → "PhD in Computer Science"
4. Update: admissions_url in database
```

**Run with:** `npm run scrape:fix-urls`

### 3. Manual URL Pattern Script (`fix-program-links.ts`)
**What it does:**
- Uses predefined URL patterns for each school
- Attempts to construct program URLs based on school-specific formats
- Validates URLs by making HTTP requests

**Success rate:** 24% (found 24 URLs out of 100 tested)

**Run with:** `npm run fix:links`

## Current Status

**Script is running** and automatically fixing URLs for all 11 Canadian universities.

### Progress (as of last check):
- ✅ University of Toronto: 19/24 programs matched
- ✅ University of British Columbia: 23/24 programs matched
- 🔄 McGill University: In progress...
- ⏳ 8 more schools remaining

### Expected Outcome:
- Estimated 200-400 programs will have correct URLs added
- Match rate: ~70-80% for programs that exist in school directories
- Some programs may not match if:
  - Program names differ significantly between database and school website
  - Program is not listed in the school's graduate directory
  - Program page structure doesn't match expected patterns

## Files Generated

1. **link-verification-report.json** - Full report of all 1,000 programs and their URL status
2. **url-fix-full-report.json** - List of all programs that got URLs added
3. **link-fix-report.json** - Report from manual pattern-based fixing

## Next Steps

1. **Wait for script to complete** (should take 5-10 minutes)
2. **Review the report** to see how many URLs were added
3. **Run verification again** (`npm run verify:links`) to check final status
4. **Manual review** of problematic programs that still don't have URLs
5. **Test program detail pages** in browser to confirm links work

## Manual Cleanup Required

After automated fixing, some programs will still need manual attention:

### Programs likely to need manual URLs:
- Business schools (often have separate domains like rotman.utoronto.ca)
- Professional programs (MBA, Executive MBA)
- Interdisciplinary programs (may not be in standard directory)
- Recently added programs (not yet in graduate directory)

### How to manually add URLs:
```sql
UPDATE programs
SET admissions_url = 'https://www.school.ca/program-page'
WHERE id = 'program-uuid-here';
```

Or create a CSV of manual fixes and import with a script.

## Commands Reference

```bash
# Verify all program links (check status)
npm run verify:links

# Automated URL discovery and fix (recommended)
npm run scrape:fix-urls

# Pattern-based URL fixing
npm run fix:links
```

## Technical Details

### Fuzzy Matching Algorithm
The script uses intelligent matching to link database programs with scraped URLs:

1. **Text normalization**: Remove punctuation, lowercase, trim
2. **Word matching**: "Master of Business Administration" matches "MBA"
3. **Partial matches**: "Computer Science" matches "PhD in Computer Science"
4. **Threshold**: 60% of significant words must match

### Rate Limiting
- 200ms delay between URL checks
- 2000ms delay between schools
- Prevents overwhelming university servers

### Error Handling
- Timeouts after 10-15 seconds
- Graceful degradation if school directory can't be scraped
- Continues processing even if individual schools fail

## Database Schema

The `programs` table has these URL-related columns:
- `admissions_url` (TEXT) - Link to program's admissions/info page
- This is displayed in program detail pages as "Apply Now →"

The `schools` table also has:
- `website` (TEXT) - Link to school's homepage
- Displayed as "Visit Website →" in program detail pages
