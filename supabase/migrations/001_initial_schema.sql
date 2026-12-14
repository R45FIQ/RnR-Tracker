-- 001_initial_schema.sql
-- Quarterly R&R Management System (AIESEC in UMM)
-- Persistent PostgreSQL schema for Supabase

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users / Evaluators (linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'Team Leader Talent Analytics',
    email TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-provision evaluator row on Supabase Auth sign-up
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_display TEXT;
    v_username TEXT;
BEGIN
    v_display := COALESCE(
        NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''),
        SPLIT_PART(COALESCE(NEW.email, 'evaluator'), '@', 1)
    );
    v_username := LOWER(REGEXP_REPLACE(COALESCE(NEW.email, NEW.id::TEXT), '[^a-zA-Z0-9_]+', '_', 'g'));

    INSERT INTO public.users (auth_user_id, username, display_name, role, email, is_active)
    VALUES (
        NEW.id,
        v_username,
        v_display,
        COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'role'), ''), 'Team Leader Talent Analytics'),
        NEW.email,
        TRUE
    )
    ON CONFLICT (auth_user_id) DO UPDATE SET
        email = EXCLUDED.email,
        display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), public.users.display_name);

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 2. System Settings
CREATE TABLE IF NOT EXISTS public.system_settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL,
    description TEXT,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.system_settings (setting_key, setting_value, description, updated_by)
VALUES
    ('organization_name', 'AIESEC in UMM', 'Nama organisasi pada laporan Quarterly R&R', 'system'),
    ('exclusion_scope_mode', 'UNCONFIRMED', 'Cakupan pengecualian: UNCONFIRMED, ALL_CATEGORIES, atau SPECIFIC_CATEGORIES', 'system'),
    ('exclusion_scope_categories', '[]', 'Daftar kode kategori saat mode SPECIFIC_CATEGORIES', 'system'),
    ('winner_limits_json', '{}', 'Batas jumlah pemenang terkonfigurasi per kategori', 'system'),
    ('result_aggregation_policy', 'SUM_NON_EMPTY', 'Kebijakan agregasi indikator menjadi Result kategori', 'system')
ON CONFLICT (setting_key) DO NOTHING;

-- 3. Departments & Functionals
CREATE TABLE IF NOT EXISTS public.departments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    description TEXT DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.functionals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Master Members, Aliases & Distinct Pairs
CREATE TABLE IF NOT EXISTS public.members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_code TEXT UNIQUE,
    full_name TEXT NOT NULL,
    normalized_name TEXT NOT NULL UNIQUE,
    role_group TEXT NOT NULL DEFAULT 'UNASSIGNED' CHECK (role_group IN ('VP_MB', 'GB', 'UNASSIGNED')),
    role_title TEXT DEFAULT '',
    department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    functional_id UUID REFERENCES public.functionals(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.member_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
    alias_name TEXT NOT NULL,
    normalized_alias TEXT NOT NULL UNIQUE,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.distinct_name_pairs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    normalized_name_a TEXT NOT NULL,
    normalized_name_b TEXT NOT NULL,
    created_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (normalized_name_a, normalized_name_b)
);

-- 5. Quarterly Evaluations
CREATE TABLE IF NOT EXISTS public.quarterly_evaluations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    term_year INTEGER NOT NULL CHECK (term_year BETWEEN 2020 AND 2100),
    quarter TEXT NOT NULL CHECK (quarter IN ('Q1', 'Q2', 'Q3', 'Q4')),
    period_label TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'CALCULATED', 'FINALIZED')),
    current_step INTEGER NOT NULL DEFAULT 1,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (term_year, quarter, is_demo)
);

-- 6. Monthly Reports (metadata + Supabase Storage pointer)
CREATE TABLE IF NOT EXISTS public.monthly_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id UUID NOT NULL REFERENCES public.quarterly_evaluations(id) ON DELETE CASCADE,
    month_slot INTEGER NOT NULL CHECK (month_slot IN (1, 2, 3)),
    month_number INTEGER NOT NULL CHECK (month_number BETWEEN 1 AND 12),
    month_name TEXT NOT NULL,
    calendar_year INTEGER NOT NULL,
    report_scope TEXT NOT NULL DEFAULT 'AUTO',
    original_filename TEXT NOT NULL,
    storage_bucket TEXT NOT NULL DEFAULT 'rnr-uploads',
    storage_path TEXT NOT NULL,
    file_size_bytes BIGINT DEFAULT 0,
    file_format TEXT NOT NULL,
    validation_status TEXT NOT NULL DEFAULT 'PENDING',
    validation_summary JSONB NOT NULL DEFAULT '{}'::JSONB,
    parsed_payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    is_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    uploaded_by TEXT NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Monthly Scores (raw preserved cell values)
CREATE TABLE IF NOT EXISTS public.monthly_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    monthly_report_id UUID NOT NULL REFERENCES public.monthly_reports(id) ON DELETE CASCADE,
    evaluation_id UUID NOT NULL REFERENCES public.quarterly_evaluations(id) ON DELETE CASCADE,
    month_slot INTEGER NOT NULL CHECK (month_slot IN (1, 2, 3)),
    entity_type TEXT NOT NULL CHECK (entity_type IN ('individual', 'department', 'functional')),
    entity_id UUID,
    raw_entity_name TEXT NOT NULL,
    raw_member_code TEXT DEFAULT '',
    monthly_category TEXT NOT NULL,
    indicator_name TEXT NOT NULL,
    raw_value TEXT DEFAULT '',
    numeric_value DOUBLE PRECISION,
    value_status TEXT NOT NULL CHECK (value_status IN ('VALID', 'EMPTY', 'NOT_AVAILABLE', 'NOT_RECORDED', 'INVALID')),
    row_number INTEGER,
    sheet_name TEXT,
    raw_result_value DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Indicator Mappings (NULL evaluation_id = global default template)
CREATE TABLE IF NOT EXISTS public.indicator_mappings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id UUID REFERENCES public.quarterly_evaluations(id) ON DELETE CASCADE,
    quarterly_category_code TEXT NOT NULL,
    quarterly_category_name TEXT NOT NULL,
    entity_scope TEXT NOT NULL CHECK (entity_scope IN ('individual', 'department', 'functional')),
    quarterly_indicator TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'MONTHLY_INDICATOR' CHECK (source_type IN ('MONTHLY_INDICATOR', 'DERIVED', 'MANUAL', 'NOT_AVAILABLE')),
    source_monthly_category TEXT,
    source_monthly_indicator TEXT,
    formula TEXT NOT NULL DEFAULT 'NEEDS_CONFIG' CHECK (formula IN ('SUM', 'AVERAGE', 'MAX', 'MIN', 'LATEST', 'MANUAL', 'NEEDS_CONFIG')),
    weight DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    is_required BOOLEAN NOT NULL DEFAULT TRUE,
    status TEXT NOT NULL DEFAULT 'NEEDS_CONFIGURATION' CHECK (status IN ('NEEDS_CONFIGURATION', 'CONFIGURED')),
    cohort_filter TEXT NOT NULL DEFAULT 'ALL',
    notes TEXT DEFAULT '',
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed Global Default Indicator Mappings (all start NEEDS_CONFIGURATION)
INSERT INTO public.indicator_mappings (
    evaluation_id, quarterly_category_code, quarterly_category_name, entity_scope,
    quarterly_indicator, source_type, source_monthly_category, source_monthly_indicator,
    formula, weight, is_required, status, cohort_filter, notes, updated_by
)
SELECT NULL, v.cat_code, v.cat_name, v.scope, v.ind_name, v.src_type, v.hint_cat, v.hint_ind,
       'NEEDS_CONFIG', 1.0, v.is_req, 'NEEDS_CONFIGURATION', v.cohort, v.notes, 'system'
FROM (VALUES
    ('best_vp_mb', 'BEST VP & MB', 'individual', 'PDP SCORE', 'MONTHLY_INDICATOR', 'The Rising Star', 'PDP Score', TRUE, 'VP_MB', 'Referensi bulanan: The Rising Star -> PDP Score'),
    ('best_vp_mb', 'BEST VP & MB', 'individual', 'MX NPS', 'MONTHLY_INDICATOR', 'The Rising Star', 'MX Implementation NPS', TRUE, 'VP_MB', 'Referensi bulanan: The Rising Star -> MX Implementation NPS'),
    ('best_vp_mb', 'BEST VP & MB', 'individual', 'MX IMPLEMENTATION', 'MONTHLY_INDICATOR', 'The Rising Star', 'MX Implementation NPS', TRUE, 'VP_MB', 'Referensi bulanan: The Rising Star -> MX Implementation NPS'),
    ('best_vp_mb', 'BEST VP & MB', 'individual', 'FUNCTIONAL ACTIVITIES', 'MANUAL', NULL, NULL, FALSE, 'VP_MB', 'Tidak tersedia di referensi bulanan September; pilih sumber atau MANUAL'),
    ('best_vp_mb', 'BEST VP & MB', 'individual', 'RESPECT', 'MONTHLY_INDICATOR', 'The Rising Star', 'Respect', TRUE, 'VP_MB', 'Referensi bulanan: The Rising Star -> Respect'),

    ('best_gb', 'BEST GB', 'individual', 'PDP SCORE', 'MONTHLY_INDICATOR', 'Most Outstanding Player', 'PDP Score', TRUE, 'GB', 'Referensi bulanan: Most Outstanding Player -> PDP Score'),
    ('best_gb', 'BEST GB', 'individual', 'HIGH ROLE', 'MONTHLY_INDICATOR', 'Most Outstanding Player', 'High Role', TRUE, 'GB', 'Referensi bulanan: Most Outstanding Player -> High Role'),
    ('best_gb', 'BEST GB', 'individual', 'RESPECT', 'MONTHLY_INDICATOR', 'Most Outstanding Player', 'Respect', TRUE, 'GB', 'Referensi bulanan: Most Outstanding Player -> Respect'),
    ('best_gb', 'BEST GB', 'individual', 'LOCAL CONFERENCE ATTENDED', 'MONTHLY_INDICATOR', 'Most Valuable Player', 'Local Conference Attended', FALSE, 'GB', 'Referensi bulanan: Most Valuable Player -> Local Conference Attended'),

    ('striving_for_excellence', 'Striving for Excellence', 'individual', 'PDP SCORE', 'MONTHLY_INDICATOR', 'Most Valuable Player', 'PDP Score', TRUE, 'ALL', 'Referensi bulanan: Most Valuable Player -> PDP Score'),
    ('striving_for_excellence', 'Striving for Excellence', 'individual', 'HIGH ROLE', 'MONTHLY_INDICATOR', 'Most Valuable Player', 'High Role', TRUE, 'ALL', 'Referensi bulanan: Most Valuable Player -> High Role'),
    ('striving_for_excellence', 'Striving for Excellence', 'individual', 'CTA', 'MANUAL', NULL, NULL, FALSE, 'ALL', 'Tidak tersedia di referensi bulanan September; pilih sumber atau MANUAL'),

    ('demonstrating_integrity', 'Demonstrating Integrity & Acting sustainability', 'department', 'FINDING TRACKER', 'MONTHLY_INDICATOR', 'Demonstrating Integrity & Acting sustainability', 'FINDING TRACKER', FALSE, 'ALL_DEPARTMENTS', 'Indikator level Department'),
    ('demonstrating_integrity', 'Demonstrating Integrity & Acting sustainability', 'department', 'DEPARTMENT ACTIVITIES', 'MONTHLY_INDICATOR', 'Demonstrating Integrity & Acting sustainability', 'DEPARTMENT ACTIVITIES', FALSE, 'ALL_DEPARTMENTS', 'Indikator level Department'),
    ('demonstrating_integrity', 'Demonstrating Integrity & Acting sustainability', 'department', 'FEEDBACK', 'MONTHLY_INDICATOR', 'Demonstrating Integrity & Acting sustainability', 'FEEDBACK', FALSE, 'ALL_DEPARTMENTS', 'Indikator level Department'),
    ('demonstrating_integrity', 'Demonstrating Integrity & Acting sustainability', 'department', 'MX NPS', 'MONTHLY_INDICATOR', 'Demonstrating Integrity & Acting sustainability', 'MX NPS', FALSE, 'ALL_DEPARTMENTS', 'Indikator level Department'),
    ('demonstrating_integrity', 'Demonstrating Integrity & Acting sustainability', 'department', 'MX IMPLEMENTATION', 'MONTHLY_INDICATOR', 'Demonstrating Integrity & Acting sustainability', 'MX IMPLEMENTATION', FALSE, 'ALL_DEPARTMENTS', 'Indikator level Department'),
    ('demonstrating_integrity', 'Demonstrating Integrity & Acting sustainability', 'department', 'ACTIVE MEMBER', 'MONTHLY_INDICATOR', 'Demonstrating Integrity & Acting sustainability', 'ACTIVE MEMBER', FALSE, 'ALL_DEPARTMENTS', 'Indikator level Department'),

    ('activating_leadership', 'Activiting Leadership', 'individual', 'PDP SCORE', 'MONTHLY_INDICATOR', 'The Rising Star', 'PDP Score', TRUE, 'VP_MB', 'Referensi bulanan: The Rising Star -> PDP Score'),
    ('activating_leadership', 'Activiting Leadership', 'individual', 'MX NPS', 'MONTHLY_INDICATOR', 'The Rising Star', 'MX Implementation NPS', TRUE, 'VP_MB', 'Referensi bulanan: The Rising Star -> MX Implementation NPS'),
    ('activating_leadership', 'Activiting Leadership', 'individual', 'MX IMPLEMENTATION', 'MONTHLY_INDICATOR', 'The Rising Star', 'MX Implementation NPS', FALSE, 'VP_MB', 'Referensi bulanan: The Rising Star -> MX Implementation NPS'),
    ('activating_leadership', 'Activiting Leadership', 'individual', 'O2O', 'MANUAL', NULL, NULL, FALSE, 'VP_MB', 'Tidak tersedia di referensi bulanan September; pilih sumber atau MANUAL'),
    ('activating_leadership', 'Activiting Leadership', 'individual', 'ACTIVE MEMBER', 'MANUAL', NULL, NULL, FALSE, 'VP_MB', 'Tidak tersedia di referensi bulanan September; pilih sumber atau MANUAL'),
    ('activating_leadership', 'Activiting Leadership', 'individual', 'LEADER', 'MANUAL', NULL, NULL, FALSE, 'VP_MB', 'Tidak tersedia di referensi bulanan September; pilih sumber atau MANUAL'),

    ('enjoying_participation', 'Enjoying Partisipation', 'individual', 'ACTIVE JOIN LC ACTIVITY', 'MONTHLY_INDICATOR', 'Most Valuable Player', 'Work Activity', FALSE, 'GB', 'Referensi bulanan: Most Valuable Player -> Work Activity'),
    ('enjoying_participation', 'Enjoying Partisipation', 'individual', 'HIGH ROLE', 'MONTHLY_INDICATOR', 'Most Outstanding Player', 'High Role', TRUE, 'GB', 'Referensi bulanan: Most Outstanding Player -> High Role'),
    ('enjoying_participation', 'Enjoying Partisipation', 'individual', 'POP UP', 'MONTHLY_INDICATOR', 'Most Valuable Player', 'Pop Up', FALSE, 'GB', 'Referensi bulanan: Most Valuable Player -> Pop Up'),
    ('enjoying_participation', 'Enjoying Partisipation', 'individual', 'FINDING TRACKER', 'MONTHLY_INDICATOR', 'Most Valuable Player', 'HR Tools Fulfill Before Deadline or No Finding', FALSE, 'GB', 'Referensi bulanan: Most Valuable Player -> HR Tools Fulfill Before Deadline or No Finding'),

    ('living_diversity', 'Living Diversity', 'functional', 'FINDING TRACKER', 'MONTHLY_INDICATOR', 'Living Diversity', 'FINDING TRACKER', FALSE, 'ALL_FUNCTIONALS', 'Indikator level Functional'),
    ('living_diversity', 'Living Diversity', 'functional', 'ACTIVE MEMBER', 'MONTHLY_INDICATOR', 'Living Diversity', 'ACTIVE MEMBER', FALSE, 'ALL_FUNCTIONALS', 'Indikator level Functional'),
    ('living_diversity', 'Living Diversity', 'functional', 'MEMBER & LEADERSHIP RELATIONSHIP', 'MONTHLY_INDICATOR', 'Living Diversity', 'MEMBER & LEADERSHIP RELATIONSHIP', FALSE, 'ALL_FUNCTIONALS', 'Indikator level Functional'),
    ('living_diversity', 'Living Diversity', 'functional', 'RESPECT', 'MONTHLY_INDICATOR', 'Living Diversity', 'RESPECT', FALSE, 'ALL_FUNCTIONALS', 'Indikator level Functional')
) AS v(cat_code, cat_name, scope, ind_name, src_type, hint_cat, hint_ind, is_req, cohort, notes)
WHERE NOT EXISTS (SELECT 1 FROM public.indicator_mappings WHERE evaluation_id IS NULL);

-- 9. Manual Indicator Values
CREATE TABLE IF NOT EXISTS public.manual_indicator_values (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id UUID NOT NULL REFERENCES public.quarterly_evaluations(id) ON DELETE CASCADE,
    quarterly_category_code TEXT NOT NULL,
    quarterly_indicator TEXT NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('individual', 'department', 'functional')),
    entity_id UUID NOT NULL,
    value DOUBLE PRECISION,
    value_status TEXT NOT NULL DEFAULT 'MANUAL',
    notes TEXT DEFAULT '',
    updated_by TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (evaluation_id, quarterly_category_code, quarterly_indicator, entity_type, entity_id)
);

-- 10. Exclusion Records
CREATE TABLE IF NOT EXISTS public.exclusion_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL CHECK (entity_type IN ('individual', 'department', 'functional')),
    member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
    department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
    functional_id UUID REFERENCES public.functionals(id) ON DELETE SET NULL,
    member_code TEXT,
    entity_name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    previous_term_year INTEGER NOT NULL,
    previous_quarter TEXT NOT NULL,
    awarded_category TEXT NOT NULL,
    scope_type TEXT NOT NULL DEFAULT 'USE_SYSTEM_POLICY' CHECK (scope_type IN ('USE_SYSTEM_POLICY', 'ALL_CATEGORIES', 'SPECIFIC_CATEGORIES')),
    specific_categories JSONB NOT NULL DEFAULT '[]'::JSONB,
    reason TEXT NOT NULL,
    notes TEXT DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_demo BOOLEAN NOT NULL DEFAULT FALSE,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Quarterly Scores (cell-level calculated outputs & trace)
CREATE TABLE IF NOT EXISTS public.quarterly_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id UUID NOT NULL REFERENCES public.quarterly_evaluations(id) ON DELETE CASCADE,
    quarterly_category_code TEXT NOT NULL,
    quarterly_indicator TEXT NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('individual', 'department', 'functional')),
    entity_id UUID NOT NULL,
    calculated_value DOUBLE PRECISION,
    value_status TEXT NOT NULL CHECK (value_status IN ('CALCULATED', 'EMPTY', 'MISSING_DATA', 'MANUAL', 'NEEDS_CONFIGURATION')),
    formula_used TEXT NOT NULL,
    source_month_1 TEXT,
    source_month_2 TEXT,
    source_month_3 TEXT,
    trace JSONB NOT NULL DEFAULT '{}'::JSONB,
    calculated_by TEXT NOT NULL,
    calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (evaluation_id, quarterly_category_code, quarterly_indicator, entity_type, entity_id)
);

-- 12. Quarterly Results (ranking & eligibility per entity per category)
CREATE TABLE IF NOT EXISTS public.quarterly_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id UUID NOT NULL REFERENCES public.quarterly_evaluations(id) ON DELETE CASCADE,
    quarterly_category_code TEXT NOT NULL,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('individual', 'department', 'functional')),
    entity_id UUID NOT NULL,
    entity_name TEXT NOT NULL,
    total_result DOUBLE PRECISION,
    result_status TEXT NOT NULL DEFAULT 'CALCULATED',
    original_rank INTEGER,
    eligible_rank INTEGER,
    is_tie BOOLEAN NOT NULL DEFAULT FALSE,
    tie_group_size INTEGER NOT NULL DEFAULT 1,
    manual_tie_break_rank INTEGER,
    tie_break_note TEXT,
    eligibility_status TEXT NOT NULL DEFAULT 'ELIGIBLE',
    exclusion_record_id UUID REFERENCES public.exclusion_records(id) ON DELETE SET NULL,
    exclusion_reason TEXT,
    calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (evaluation_id, quarterly_category_code, entity_type, entity_id)
);

-- 13. Nominations & Review Notes
CREATE TABLE IF NOT EXISTS public.nominations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id UUID NOT NULL REFERENCES public.quarterly_evaluations(id) ON DELETE CASCADE,
    category_name TEXT NOT NULL,
    category_code TEXT,
    entity_scope TEXT NOT NULL CHECK (entity_scope IN ('individual', 'department', 'functional')),
    entity_id UUID,
    candidate_name TEXT NOT NULL,
    nominator_name TEXT NOT NULL,
    reason TEXT NOT NULL,
    candidate_score DOUBLE PRECISION,
    nomination_type TEXT NOT NULL DEFAULT 'MANUAL',
    status TEXT NOT NULL DEFAULT 'Nominated' CHECK (status IN ('Recommended', 'Nominated', 'Under Review', 'Approved', 'Rejected', 'Excluded')),
    evaluator_notes TEXT DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.nomination_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nomination_id UUID NOT NULL REFERENCES public.nominations(id) ON DELETE CASCADE,
    previous_status TEXT,
    new_status TEXT NOT NULL,
    note TEXT NOT NULL,
    author TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Immutable Evaluation History / Audit Trail
CREATE TABLE IF NOT EXISTS public.evaluation_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evaluation_id UUID REFERENCES public.quarterly_evaluations(id) ON DELETE SET NULL,
    action_type TEXT NOT NULL,
    entity_type TEXT,
    entity_id UUID,
    summary TEXT NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::JSONB,
    performed_by TEXT NOT NULL,
    performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_monthly_scores_eval_slot ON public.monthly_scores(evaluation_id, month_slot);
CREATE INDEX IF NOT EXISTS idx_monthly_scores_entity ON public.monthly_scores(evaluation_id, entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_quarterly_scores_eval ON public.quarterly_scores(evaluation_id, quarterly_category_code);
CREATE INDEX IF NOT EXISTS idx_quarterly_results_eval ON public.quarterly_results(evaluation_id, quarterly_category_code);
CREATE INDEX IF NOT EXISTS idx_nominations_eval ON public.nominations(evaluation_id);
CREATE INDEX IF NOT EXISTS idx_history_eval ON public.evaluation_history(evaluation_id);
