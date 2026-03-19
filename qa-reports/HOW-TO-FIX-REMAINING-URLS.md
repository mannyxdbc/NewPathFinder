# How to Fix the Remaining ~800 Program URLs

## Current Status
- ✅ **137 programs** have working URLs (after automated fix)
- ⚠️  **863 programs** still need URLs
- 🎯 **Goal:** Get to 80%+ coverage (800+ programs with URLs)

## Strategy: 3-Phase Approach

### Phase 1: Intelligent Search-Based Discovery (RECOMMENDED - START HERE)
**Best for:** UofT, UBC, McGill programs
**Expected:** 100-200 more URLs

The intelligent finder searches each school's website for the program:

```bash
# Process 50 programs
npm run find:urls

# Process 100 programs
npm run find:urls 100

# Process all remaining
npm run find:urls 1000
```

**How it works:**
1. Queries school's search page with program name
2. Extracts relevant links from search results
3. Automatically updates database
4. Much smarter than directory scraping

**Advantages:**
- Finds programs not in main directory
- Better matching for variant names
- Works even if directory structure changes

---

### Phase 2: Bulk CSV Import (FAST - FOR KNOWN URLs)
**Best for:** Business schools, popular programs
**Expected:** 50-100 URLs

If you already know URLs for multiple programs, use CSV import:

#### Step 1: Create CSV file
```csv
school_name,program_name,admissions_url
University of Toronto,Master of Business Administration,https://www.rotman.utoronto.ca/programmes/full-time-mba
McGill University,Master of Business Administration,https://www.mcgill.ca/desautels/programs/mba
York University,Master of Business Administration,https://schulich.yorku.ca/programs/mba/
```

#### Step 2: Import
```bash
npm run import:urls data/program-urls.csv
```

**Where to get URLs:**
- Official school websites
- Business school program pages (Rotman, Sauder, Desautels, etc.)
- Professional program directories

---

### Phase 3: Re-scrape with URL Capture (COMPREHENSIVE - MOST EFFORT)
**Best for:** BC and Ontario universities
**Expected:** 300-500 URLs

Update our existing scrapers to capture URLs during import:

#### For BC Universities:
1. Edit `lib/scrapers/bc-universities.ts`
2. Add URL capture to each school's scraper:
```typescript
const programUrl = $(programLink).attr('href')
// ... when creating program object:
{
  name: programName,
  admissions_url: programUrl, // ← ADD THIS
  // ... other fields
}
```

3. Re-run import:
```bash
npm run import:bc
```

#### For Ontario Universities:
1. Edit `lib/scrapers/ontario-universities.ts`
2. Add same URL capture logic
3. Re-run:
```bash
npm run import:ontario  # if script exists
```

---

## Recommended Order

### Week 1: Quick Wins (2-3 hours)
```bash
# 1. Run intelligent finder for UofT, UBC, McGill
npm run find:urls 200

# 2. Manually create CSV for top business schools
# Add URLs for: MBA programs at Rotman, Sauder, Schulich, Ivey, Smith

# 3. Import the CSV
npm run import:urls data/business-schools.csv

# Expected result: +250-300 URLs (total: ~400)
```

### Week 2: Comprehensive Fix (4-6 hours)
```bash
# 1. Update BC scraper with URL capture
# Edit lib/scrapers/bc-universities.ts

# 2. Re-run BC import
npm run import:bc

# 3. Update Ontario scraper
# Edit lib/scrapers/ontario-universities.ts

# Expected result: +400-500 URLs (total: ~800+)
```

### Week 3: Final Cleanup (2-3 hours)
```bash
# 1. Verify all links
npm run verify:links

# 2. Fix dead links
# Use generated report to identify and fix issues

# 3. Manual additions for edge cases
# Professional programs, executive programs, special cohorts

# Expected result: 80-90% coverage
```

---

## School-Specific Notes

### High Priority (lots of programs, clear URL patterns)

**University of Toronto:**
- Graduate programs: `https://www.sgs.utoronto.ca/programs/[program-slug]/`
- Rotman MBA: `https://www.rotman.utoronto.ca/programmes/[program-name]`
- Strategy: Use `npm run find:urls` - already has search strategy

**UBC:**
- Pattern: `https://www.grad.ubc.ca/prospective-students/graduate-degree-programs/[degree]-[program]`
- Sauder MBA: `https://www.sauder.ubc.ca/programs/[program-name]`
- Strategy: Use `npm run find:urls`

**McGill:**
- Desautels MBA: `https://www.mcgill.ca/desautels/programs/mba`
- Other programs: `https://www.mcgill.ca/gps/programs/[program-name]`
- Strategy: CSV import for known programs

**York University:**
- Schulich: `https://schulich.yorku.ca/programs/[program-name]/`
- Other: `https://www.yorku.ca/gradstudies/programs/[program-name]`
- Strategy: CSV import (directory scraping failed)

**Simon Fraser:**
- Pattern: `https://www.sfu.ca/gradstudies/apply/programs/[program-name].html`
- Beedie: `https://beedie.sfu.ca/programs/[program-name]`
- Strategy: Re-scrape with URL capture

**Western (Ivey):**
- Ivey MBA: `https://www.ivey.uwo.ca/programs/mba/`
- Other: `https://grad.uwo.ca/programs/program.cfm?id=[program-id]`
- Strategy: CSV import for Ivey, intelligent search for others

**Queen's (Smith):**
- Smith MBA: `https://smith.queensu.ca/grad_studies/mba/index.php`
- Other: `https://www.queensu.ca/grad-postdoc/grad-studies/programs/[program-name]`
- Strategy: CSV import

---

## Scripts Reference

| Command | Purpose | Best For |
|---------|---------|----------|
| `npm run verify:links` | Check all URLs | Verification |
| `npm run find:urls [N]` | Intelligent search | UofT, UBC, McGill |
| `npm run import:urls [CSV]` | Bulk CSV import | Known URLs |
| `npm run scrape:fix-urls` | Directory scraping | One-time batch fix |
| `npm run fix:links` | Pattern matching | Backup option |

---

## Manual URL Research Tips

### Finding Program URLs
1. **Google Search:**
   ```
   site:university.ca "[Program Name]" graduate admissions
   ```

2. **School Graduate Directory:**
   - UofT: https://www.sgs.utoronto.ca/programs/
   - UBC: https://www.grad.ubc.ca/prospective-students/graduate-degree-programs
   - McGill: https://www.mcgill.ca/gps/programs

3. **Business School Sites:**
   - Often separate domains (rotman.utoronto.ca, sauder.ubc.ca)
   - Check /programs/ or /programmes/ paths

### Verifying URLs
- Click the link - does it go to the right program?
- Check for "Apply Now" or "Admissions" info
- Verify school name and program name match

---

## Expected Results

| Phase | Time | URLs Added | Total Coverage |
|-------|------|------------|----------------|
| Current | - | 137 | 13.7% |
| Phase 1 (find:urls) | 1h | +200 | ~34% |
| Phase 2 (CSV) | 1h | +100 | ~44% |
| Phase 3 (Re-scrape) | 4h | +400 | ~82% |
| **Total** | **6-7h** | **+700** | **~82%** |

---

## Troubleshooting

**Q: Script says "No programs found"**
A: The school name in CSV must match EXACTLY the name in database. Run:
```sql
SELECT DISTINCT schools.name FROM programs
INNER JOIN schools ON programs.school_id = schools.id;
```

**Q: Intelligent finder returns wrong URLs**
A: Add better matching logic to the strategy for that school in `intelligent-url-finder.ts`

**Q: Some URLs are dead (404)**
A: Run `npm run verify:links` to identify dead links, then update them manually

**Q: How do I know which schools have the most missing URLs?**
A: Check the verification report JSON file for breakdown by school

---

## Next Steps

1. **Run intelligent finder immediately** to get quick wins:
   ```bash
   npm run find:urls 100
   ```

2. **Create CSV for business schools** (30 minutes of research)

3. **Update BC scraper** and re-import (the most impactful)

4. **Monitor progress** with `npm run verify:links`

---

## Need Help?

- Check `link-verification-report.json` for current status
- Look at `url-fix-full-report.json` for successful matches
- Review `LINK-FIX-SUMMARY.md` for technical details
