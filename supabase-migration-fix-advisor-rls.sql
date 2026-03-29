-- Migration: Fix program_advisors RLS + backfill missing advisor records
-- Run this in Supabase SQL Editor

-- ============================================================================
-- STEP 1: Fix RLS policy
-- Problem: Advisors require auth (auth.uid() IS NOT NULL), blocking public access
-- Fix: Match tuition/admission_requirements pattern — public read for published programs
-- ============================================================================

DROP POLICY IF EXISTS "advisors_select_authenticated" ON program_advisors;

CREATE POLICY "advisors_select_published" ON program_advisors
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM programs WHERE programs.id = program_advisors.program_id AND programs.is_published = true)
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND is_admin = true)
  );

-- ============================================================================
-- STEP 2: Backfill advisor records for existing programs that have none
-- Creates a generic "Admissions Office" contact using school name + program level
-- ============================================================================

INSERT INTO program_advisors (program_id, name, title, role_type)
SELECT
  p.id,
  s.name || ' ' ||
    CASE WHEN pl.name = 'graduate' THEN 'Graduate Admissions'
         WHEN pl.name = 'professional' THEN 'Professional Admissions'
         ELSE 'Admissions'
    END,
  'Admissions Office',
  'admissions_office'
FROM programs p
JOIN schools s ON s.id = p.school_id
JOIN program_levels pl ON pl.id = p.level_id
WHERE p.is_published = true
  AND NOT EXISTS (
    SELECT 1 FROM program_advisors pa WHERE pa.program_id = p.id
  );
