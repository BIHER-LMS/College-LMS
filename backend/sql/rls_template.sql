-- ============================================================================
-- Canonical Supabase RLS Policy Template for All New Feature Tables
-- Append this block (substituting <table_name>) to every feature migration SQL.
-- ============================================================================

ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.<table_name> FROM anon, authenticated, PUBLIC;

CREATE POLICY "deny_anon_all_<table_name>"
  ON public.<table_name>
  FOR ALL
  TO anon
  USING (false)
  WITH CHECK (false);

CREATE POLICY "deny_auth_all_<table_name>"
  ON public.<table_name>
  FOR ALL
  TO authenticated
  USING (false)
  WITH CHECK (false);
