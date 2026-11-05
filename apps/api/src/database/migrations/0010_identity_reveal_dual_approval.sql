-- Migration 0010: Add approved_by column to identity_reveal for dual-approval support
ALTER TABLE identity_reveal ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES app_user(id);
