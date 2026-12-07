-- ============================================================================
-- Phase 3 RLS Hardening: LMS Content, Leaves, Announcements & AI Telemetry
-- Blocks direct browser anon/authenticated PostgREST access while preserving
-- Express backend service/owner PostgreSQL queries.
-- ============================================================================

DO $$
DECLARE
  tbl text;
  target_tables text[] := ARRAY[
    'class_subjects',
    'assignments',
    'student_submissions',
    'submission_versions',
    'topics',
    'learning_contents',
    'learning_events',
    'student_content_progress',
    'student_subject_features',
    'announcements',
    'student_leaves',
    'ai_usage_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY target_tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM anon, authenticated, PUBLIC;', tbl);
      EXECUTE format('DROP POLICY IF EXISTS deny_anon_all_%I ON public.%I;', tbl, tbl);
      EXECUTE format('DROP POLICY IF EXISTS deny_auth_all_%I ON public.%I;', tbl, tbl);
      EXECUTE format('CREATE POLICY deny_anon_all_%I ON public.%I FOR ALL TO anon USING (false) WITH CHECK (false);', tbl, tbl);
      EXECUTE format('CREATE POLICY deny_auth_all_%I ON public.%I FOR ALL TO authenticated USING (false) WITH CHECK (false);', tbl, tbl);
    END IF;
  END LOOP;
END $$;
