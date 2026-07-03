-- =============================================================================
-- Migration: Add phone column to users (for SMS OTP login)
-- =============================================================================
-- Run this in the Supabase SQL Editor once. Idempotent (safe to re-run).
-- Adds a nullable phone column so users can sign in via SMS OTP through
-- Supabase Auth, matched against their existing account.
-- =============================================================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);

-- Done. Phone numbers are populated either by the import (from member contact
-- numbers) or by an admin updating each user's profile.
