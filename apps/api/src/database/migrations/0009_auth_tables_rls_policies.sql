-- 0009_auth_tables_rls_policies.sql
-- GrievEase Least-Privilege Tenant & User RLS Policies for Authentication Tables

CREATE OR REPLACE FUNCTION check_user_access(target_user_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  IF current_setting('app.is_super_admin', true) = 'true' THEN
    RETURN TRUE;
  END IF;
  IF current_setting('app.current_user', true) IS NOT NULL AND current_setting('app.current_user', true) <> '' THEN
    IF target_user_id = current_setting('app.current_user', true)::uuid THEN
      RETURN TRUE;
    END IF;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM app_user
    WHERE app_user.id = target_user_id
      AND check_tenant_access(app_user.society_id)
  );
END;
$$ LANGUAGE plpgsql;

DROP POLICY IF EXISTS activation_code_policy ON activation_code;
CREATE POLICY activation_code_policy ON activation_code FOR ALL USING (check_user_access(user_id));

DROP POLICY IF EXISTS recovery_code_policy ON recovery_code;
CREATE POLICY recovery_code_policy ON recovery_code FOR ALL USING (check_user_access(user_id));

DROP POLICY IF EXISTS security_question_policy ON security_question;
CREATE POLICY security_question_policy ON security_question FOR ALL USING (check_user_access(user_id));

DROP POLICY IF EXISTS password_reset_ticket_policy ON password_reset_ticket;
CREATE POLICY password_reset_ticket_policy ON password_reset_ticket FOR ALL USING (check_user_access(user_id));

DROP POLICY IF EXISTS totp_secret_policy ON totp_secret;
CREATE POLICY totp_secret_policy ON totp_secret FOR ALL USING (check_user_access(user_id));

DROP POLICY IF EXISTS totp_backup_code_policy ON totp_backup_code;
CREATE POLICY totp_backup_code_policy ON totp_backup_code FOR ALL USING (check_user_access(user_id));

DROP POLICY IF EXISTS device_session_policy ON device_session;
CREATE POLICY device_session_policy ON device_session FOR ALL USING (check_user_access(user_id));

