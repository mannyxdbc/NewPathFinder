/**
 * Shared slug utilities — use these across all import scripts and scrapers
 * to ensure consistent, collision-resistant slug generation.
 */

/** Converts arbitrary text to a URL-safe slug */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')                      // decompose accented chars (é → e + ́)
    .replace(/[\u0300-\u036f]/g, '')       // strip accent marks
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Generates a collision-resistant slug for a program by including
 * the degree type in the base. e.g. "Computer Science" + "MSc" → "computer-science-msc"
 *
 * Within a school, the same program name rarely appears with the same degree type,
 * so this covers the 95% case without a DB round-trip.
 */
export function programSlug(programName: string, degreeType: string): string {
  return `${slugify(programName)}-${slugify(degreeType)}`
}

/** Generates a slug for a school name */
export function schoolSlug(schoolName: string): string {
  return slugify(schoolName)
}
