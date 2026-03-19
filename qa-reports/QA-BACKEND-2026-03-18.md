# Backend QA Report — ScholarPath
**Date:** 2026-03-18
**Scope:** Backend architecture, data pipeline, import scripts, database schema, API layer

---

## Critical Issues

### 1. No API Routes Exist
`/app/api/` is completely empty. All database access happens directly in page components via the Supabase client — no abstraction, validation, or server-only logic layer. This is acceptable for an MVP but means:
- No rate limiting
- No access control
- No consistent server-side error handling

### 2. IPEDS Data is Hardcoded, Not Real
`lib/api/ipeds-fetcher.ts` returns hardcoded sample data for only 19 US universities. It does **not** call the IPEDS API. Comments in the code indicate real CSV download was planned but never implemented.

### 3. StatCan API Fetcher Falls Back to Sample Data
`lib/api/statcan-fetcher.ts` has live API call logic but immediately falls back to ~25 hardcoded universities if anything goes wrong. Only `statcan-csv-fetcher.ts` reads real data, but it depends on pre-downloaded files in `/data/` — no automation to refresh them.

### 4. School Websites are Inferred Incorrectly
URLs are generated as:
```ts
`https://www.${name.toLowerCase().replace(/\s+/g, '')}.ca`
```
So "University of British Columbia" becomes `https://www.universityofbritishcolumbia.ca` — wrong. Many school website links in the app will be dead.

---

## Data Quality Issues

### 5. Admission Requirements are Default Placeholders
Import scripts insert `gpa_minimum: 3.0`, `lor_count: 2`, `sop_required: true` for every program uniformly. These are placeholders, not actual institution requirements.

### 6. Tuition is Estimated, Not Sourced
Graduate tuition is calculated as `undergrad_tuition × 1.3` — a rough assumption, not real data. Duration is also fixed (Masters = 24 months, PhD = 60 months).

### 7. No Quebec Universities Covered
McGill, UdeM, HEC Montréal, and other francophone institutions are missing. Only BC (8 institutions) and Ontario (5 institutions) have scrapers.

### 8. Program Slug Collisions Possible
Slug generation: `name.toLowerCase().replace(/[^a-z0-9]+/g, '-')`. Two similarly-named programs at the same school will collide. A fix script exists (`scripts/fix-duplicate-slugs.ts`) but runs manually only.

---

## Code / Architecture Issues

### 9. Silent Failures in Import Scripts
Scrapers catch errors and continue execution. Partial imports produce no alerts — missing data is only discoverable by manually querying the database.

### 10. No Data Freshness Automation
`last_verified_at` timestamps exist in the schema but nothing updates them automatically. All "Fresh" badges in the UI are currently hardcoded green regardless of actual data age.

### 11. Stanford Scraper is Demo-Only
`lib/scrapers/stanford-scraper.ts` returns one hardcoded program (Stanford GSB MBA, $78k tuition, GMAT 730). It is not actually scraping Stanford.

### 12. Rate Limiting Inconsistent
Only the BC scraper implements request delays (100–200ms). Ontario and other scrapers may hammer servers without throttling.

---

## Summary Table

| # | Issue | Severity | Effort to Fix |
|---|-------|----------|---------------|
| 1 | No API routes | Low (MVP acceptable) | Medium |
| 2 | IPEDS data hardcoded | High | Medium |
| 3 | StatCan fallback to sample data | High | Low |
| 4 | School website URLs wrong | High | Low |
| 5 | Admission requirements are defaults | High | High |
| 6 | Tuition estimated not sourced | Medium | High |
| 7 | No Quebec universities | Medium | Medium |
| 8 | Slug collision risk | Medium | Low |
| 9 | Silent import failures | Medium | Low |
| 10 | Freshness badges hardcoded | Medium | Low |
| 11 | Stanford scraper is fake | Low | Low |
| 12 | Missing rate limiting | Low | Low |

---

## Priority Fix Order

| Priority | Issue | Action |
|---|---|---|
| **High** | School website URL inference | Replace with verified URLs or database field |
| **High** | IPEDS hardcoded data | Implement real IPEDS CSV download |
| **High** | StatCan CSV refresh | Add auto-download script for `/data/` files |
| **Medium** | Default admission requirements | Source real data per institution |
| **Medium** | Quebec university coverage | Add Quebec scrapers or manual import |
| **Medium** | Freshness badge wiring | Connect to `last_verified_at` column |
| **Low** | Slug collision guard | Add uniqueness check at insert time |
| **Low** | Rate limiting consistency | Add delays to Ontario scraper |
