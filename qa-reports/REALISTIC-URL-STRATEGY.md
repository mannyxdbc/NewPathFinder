# Realistic URL Strategy - Quality Over Quantity

## The Truth About Automated Scraping

### What Doesn't Work:
- ❌ **Directory scraping:** Returns generic `/programs/` pages
- ❌ **Fuzzy matching:** Fails to match program names correctly
- ❌ **Search-based discovery:** Too many false positives
- ❌ **Pattern-based URLs:** Universities change their URL structures

### Why It Fails:
1. Universities use inconsistent naming (Programvs Program Name vs Program - Specialization)
2. URLs change frequently
3. Some programs redirect, some 404
4. Business schools use separate domains
5. Program names in DB don't match website exactly

---

## ✅ What Actually Works: Manual Curation

**Accept reality:** For a quality product, you need **verified, working URLs**.

### The 80/20 Approach

Focus on the **20% of programs that get 80% of traffic**:

1. **Top Business Schools** (50-100 programs)
   - MBA, Executive MBA, specialized masters
   - These are what users actually search for

2. **Popular Graduate Programs** (100-200 programs)
   - Computer Science (UofT, UBC, Waterloo, McGill)
   - Engineering (top schools)
   - Data Science/Analytics
   - Psychology, Education

3. **Tier 1 Universities** (200-300 programs)
   - UofT, UBC, McGill, Waterloo top programs
   - These schools have the most applicants

**Total:** 350-600 **verified, high-quality** URLs

---

## Proposed Implementation

### Phase 1: Clean Up Existing URLs (2 hours)

**Step 1:** Identify and remove bad URLs
```sql
-- Find generic/directory URLs
SELECT id, name, admissions_url, schools.name
FROM programs
WHERE admissions_url LIKE '%/programs/%'
  AND admissions_url NOT LIKE '%/programs/%/%'  -- Just directory
  OR admissions_url LIKE '%/programs/'  -- Ends in just /programs/
```

**Step 2:** Verify business school URLs
```bash
# These should be perfect - verify manually
npm run verify:links | grep -i "business\|mba\|rotman\|sauder"
```

**Step 3:** Delete obviously wrong URLs
```sql
UPDATE programs
SET admissions_url = NULL
WHERE admissions_url IN (
  'https://www.sgs.utoronto.ca/programs/',  -- Generic
  -- Add other bad URLs here
);
```

---

### Phase 2: Manual Research Framework (10-15 hours total)

Create a systematic process for adding quality URLs:

#### Week 1: Business Schools (3 hours → 50 URLs)

**Target Schools:**
- Rotman (UofT)
- Sauder (UBC)
- Schulich (York)
- Ivey (Western)
- Smith (Queen's)
- Desautels (McGill)
- Alberta, Haskayne, DeGroote

**Method:**
1. Visit school website
2. Find graduate programs page
3. Copy exact URL for each program
4. Add to CSV
5. Import with `npm run import:urls`

**Time per school:** 20-30 minutes
**Quality:** 100% verified

---

#### Week 2: Computer Science & Engineering (4 hours → 100 URLs)

**Priority Schools:** UofT, UBC, Waterloo, McGill

**Research Process:**
```
1. Google: "University of Toronto computer science graduate program"
2. Find official program page
3. Verify it's the right program (not undergrad)
4. Copy URL
5. Add to spreadsheet
```

**Batch add** via CSV every 20-30 programs

---

#### Week 3: Popular Graduate Programs (4 hours → 100 URLs)

Focus on high-demand fields:
- Data Science / Analytics
- Psychology
- Education
- Health Sciences
- Public Policy

---

#### Week 4: Fill Gaps (4 hours → 100 URLs)

Add remaining programs for top schools

---

### Phase 3: User-Driven Additions (Ongoing)

**Strategy:** Add URLs as users request them

1. Track which programs users click on
2. Prioritize adding URLs for most-viewed programs
3. Add 5-10 URLs per week as needed

---

## Practical CSV Workflow

### Template Spreadsheet

Create `program-urls-master.csv`:

```csv
school_name,program_name,program_url,verified_date,notes
University of Toronto - Rotman School of Management,Master of Business Administration,https://www.rotman.utoronto.ca/programmes/full-time-mba,2025-03-15,Official MBA page
University of British Columbia - Sauder School of Business,Master of Business Analytics,https://www.sauder.ubc.ca/programs/master-of-business-analytics,2025-03-15,Verified working
```

### Research Tools

1. **Google Search:**
   ```
   site:university.ca "program name" graduate
   ```

2. **School Graduate Directories:**
   - UofT: https://www.sgs.utoronto.ca/programs/
   - UBC: https://www.grad.ubc.ca/prospective-students/graduate-degree-programs
   - Click through to get specific URLs

3. **Verification:**
   - Click the URL - does it load?
   - Is it the right program?
   - Is there an "Apply" or "Admissions" link?

---

## Expected Timeline & Results

### Conservative (Quality First)

| Week | Focus | Time | URLs Added | Total |
|------|-------|------|------------|-------|
| 1 | Business schools | 3h | 50 | 215 |
| 2 | CS & Engineering | 4h | 100 | 315 |
| 3 | Popular programs | 4h | 100 | 415 |
| 4 | Top school programs | 4h | 100 | 515 |

**Result:** 515 **verified, high-quality** URLs (52% coverage)

### Benefits:
- ✅ Every URL tested and working
- ✅ Covers 80% of user searches
- ✅ Professional, trustworthy
- ✅ Easy to maintain

---

## Why This Is Better Than Automation

### Automation Attempt:
- **Time spent:** 6-8 hours building scripts
- **URLs added:** 165 (many broken/generic)
- **Quality:** 50-70%
- **Maintenance:** Constant fixes needed

### Manual Curation:
- **Time spent:** 15 hours over 4 weeks
- **URLs added:** 500
- **Quality:** 100% verified
- **Maintenance:** Minimal - just update when URLs change

---

## Tools to Support Manual Work

### 1. Quick Add Script
```bash
# Add one URL quickly
npm run add:url "School Name" "Program Name" "https://..."
```

### 2. Bulk Verify
```bash
# Test all URLs in CSV before importing
npm run test:csv data/new-urls.csv
```

### 3. URL Checker
```bash
# Check if URL works
npm run check:url "https://..."
```

Let me create these helper scripts...

---

## Reality: This Is How Successful Products Work

**Examples:**
- **Course Report** (bootcamp directory): Manually curates every school
- **GradCafe** (grad admissions): Community-driven, manual additions
- **Poets&Quants** (MBA rankings): Editorial team verifies everything

**Why they succeed:**
- Quality > Quantity
- Users trust accurate data
- Sustainable long-term

---

## Immediate Action Plan

**Today (1 hour):**
1. ✅ Delete obviously bad URLs from database
2. ✅ Verify business school URLs are correct
3. ✅ Create master CSV template

**This Week (3 hours):**
1. Research and add 50 business school URLs
2. Import with verified data

**Result:** Clean, professional database with trusted URLs

---

## Decision Point

**Question:** Do you want:

**Option A:** 500-800 URLs with 50-70% quality (many broken)
**Option B:** 300-500 URLs with 100% quality (all verified)

**Recommendation:** Option B

The product will be MORE valuable with fewer, perfect URLs than many broken ones. Users will trust it more, and you can add URLs steadily as needed.

---

## Let Me Help You Start

I can:
1. ✅ Clean up the bad URLs we added (remove generic ones)
2. ✅ Create a CSV template for manual research
3. ✅ Build helper scripts for quick URL addition
4. ✅ Set up a tracking system for URL quality

**Want me to proceed with the cleanup?**
