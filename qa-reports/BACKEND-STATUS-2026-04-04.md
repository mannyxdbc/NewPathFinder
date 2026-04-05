# Backend Status Report — 2026-04-04

## Current Database State

| Field | Count | Coverage |
|-------|-------|----------|
| Schools | 129 | — |
| Programs | 6,088 | all published |
| Descriptions | 5,658 | 92.9% |
| Duration | 5,299 | 87.0% |
| URLs | 6,066 | 99.6% |
| **Tuition** | **1,375** | **22.6%** |
| **Requirements** | **1,346** | **22.1%** |
| Requirements w/ GPA | 323 | 5.3% |

## What Was Completed (v5)

- Imported 72 Canadian colleges/polytechnics/trade schools
- Cheerio scraper: 1,636 programs from 42 colleges
- Playwright headless scraper for JS-rendered sites
- Smart enrichment (regex-based): 1,864 programs processed (1,741 desc, 301 reqs, 145 tuition, 255 durations)
- Ontario Colleges Algolia API import: 3,235 unique programs (2,880 desc, 3,094 durations)
- LLM enrichment (Claude Haiku): 1,888 programs (393 tuition, 794 reqs, 1,117 durations, 1,504 desc)
- Removed all US-specific code (IPEDS, Stanford scraper, USD references)
- Frontend updated for Canada-only branding

---

## P0 — Critical (blocks usability)

### 1. Tuition coverage is 22.6%
Most programs show nothing for cost. This is the #1 thing prospective students look for.
- Ontario Algolia API doesn't include tuition
- LLM enrichment got 393 tuition records but many pages don't have tuition on the program page itself
- **Fix:** Scrape centralized tuition pages (most colleges have one page listing all program fees), or find more aggregator APIs with tuition data

### 2. Requirements coverage is 22.1%
Admission requirements are empty for ~78% of programs. Students can't assess eligibility.
- Only 323 have GPA minimums (5.3%)
- LLM extraction got 794, but many program pages don't list requirements directly
- **Fix:** Same as tuition — centralized admissions pages, or a second LLM pass targeting admissions-specific URLs

### 3. 12 JS-rendered colleges still have 0 programs scraped
Major Canadian colleges still missing from program listings:
- BC: Douglas College, Okanagan College
- AB: SAIT, NAIT, Bow Valley College, Olds College
- SK: Carlton Trail College, Parkland College
- MB: Red River College Polytechnic, University College of the North
- NS: Nova Scotia Community College
- NL: Marine Institute
- NU: Nunavut Arctic College

Note: Ontario colleges (Humber, Centennial, Fanshawe, Georgian, Niagara, St. Lawrence, Loyalist, Cambrian, Confederation) and Quebec colleges were partially covered by the Algolia API import.

---

## P1 — High Priority (degrades quality)

### 4. StatCan API integration is a stub
Returns 406 error, falls back to hardcoded sample data. No real statistics data.

### 5. Hardcoded homepage stats
"1,000+ Programs", "60+ Schools", "3 Programs compared" are static text, not queried from DB. We now have 6,088 programs and 129 schools.

### 6. No API routes
All database access is direct from Next.js server components. No proper API layer for future mobile apps or third-party integrations.

### 7. Country code inconsistency
Mix of 'CA' and 'Canada' across the codebase.

### 8. Many admissions_url values are just domain names
e.g., `https://www.athabascau.ca` (25 chars) instead of actual program detail pages. ~5,382 URLs are real pages (>40 chars), ~684 are short domain-only URLs that don't link to the right page.

---

## P2 — Medium Priority (technical debt)

### 9. No TypeScript types for Program schema
Using `any[]` everywhere, no shared types.

### 10. Supabase client not a singleton
Multiple instances created across components.

### 11. External URLs not sanitized
Potential XSS if admissions_url contains malicious content.

### 12. Full dataset loaded into client memory
Programs page loads all programs into client. No server-side pagination.

### 13. No search debounce
Input lag risk on slower devices.

### 14. Infinite scroll DOM never pruned
Memory leak risk as user scrolls through thousands of programs.

### 15. No loading skeletons
No visual feedback during data fetches.

### 16. GMAT enum handling bug
Treats 'optional' as 'required' in display.

---

## P3 — Low Priority (nice to have)

### 17. Filter state not in URL
Can't share or bookmark search results.

### 18. No breadcrumbs on detail page

### 19. Duration displayed in months
Shows "24 months" instead of "2 years".

### 20. Public debug routes exposed
`/test-db`, `/api/test-db` still accessible.

### 21. Data freshness automation
No scheduled re-scraping. All data is point-in-time.

### 22. Quebec French-language programs
Cegeps have limited coverage due to French keywords not matching English parsers.

---

## Recommended Next Steps (in order)

1. **Fix homepage stats** (P1, 15 min) — Query real counts from DB
2. **Scrape remaining 12 colleges** with Playwright (P0, 2-3 hrs)
3. **Centralized tuition scraping** (P0) — Many colleges have one fees page; scrape that and match by program name
4. **Second LLM pass** targeting admissions/requirements pages specifically (P0)
5. **Fix short URLs** — For programs with domain-only URLs, construct proper ones from school website + program slug
6. **Fix hardcoded stats, debug routes, country codes** (P1, quick wins)

---

## Data Pipeline Reference

```
import-colleges.ts          → creates school records (72 colleges)
scrape-college-programs.ts  → cheerio scraper (1,636 programs from 42 colleges)
scrape-with-playwright.ts   → headless browser (JS-rendered sites + detail pages)
scrape-aggregators.ts       → Algolia API (3,235 Ontario college programs)
enrich-programs-smart.ts    → Playwright + regex (tuition, reqs, desc, duration)
enrich-with-llm.ts          → Claude Haiku + Playwright (structured extraction)
firecrawl-scraper.ts        → Firecrawl API (universities, grad programs)
```
