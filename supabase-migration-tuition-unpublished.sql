-- ============================================================================
-- Migration: add programs.tuition_unpublished
-- ============================================================================
-- Programs for which tuition is genuinely unpublished (apprenticeships,
-- continuing-ed, part-time custom training, micro-credentials, professional
-- development). These should be excluded from the coverage denominator.
--
-- Run this in the Supabase SQL editor (or psql) before running
-- scripts/flag-tuition-unpublished.ts --apply.
-- ============================================================================

ALTER TABLE programs
  ADD COLUMN IF NOT EXISTS tuition_unpublished BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS programs_tuition_unpublished_idx
  ON programs(tuition_unpublished)
  WHERE tuition_unpublished = TRUE;
