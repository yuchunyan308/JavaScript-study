-- 应用运行角色：非 owner、非超级用户，因此受 RLS 约束（登录密码由 seed 设置）
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'saas_app') THEN
    CREATE ROLE saas_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO saas_app;
GRANT SELECT ON plans, tenants, subscriptions TO saas_app;
GRANT SELECT, INSERT, UPDATE ON users, feature_flags TO saas_app;
GRANT SELECT, INSERT, DELETE ON projects TO saas_app;
-- 审计日志只可追加
GRANT SELECT, INSERT ON audit_logs TO saas_app;
GRANT USAGE ON SEQUENCE audit_logs_id_seq TO saas_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['subscriptions','users','projects','feature_flags','audit_logs'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I TO saas_app
         USING (tenant_id = current_setting(''app.tenant_id'', true))
         WITH CHECK (tenant_id = current_setting(''app.tenant_id'', true))', t);
  END LOOP;
END $$;
