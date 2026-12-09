-- FindMySpecialist user accounts (PostgreSQL).
-- The app runs this automatically on first use; it is safe to run again.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,                -- UUID created by the app
  email         TEXT NOT NULL UNIQUE,            -- stored lowercase
  password_hash TEXT NOT NULL,                   -- bcrypt hash, never the password
  preferences   JSONB NOT NULL DEFAULT '{}'::jsonb, -- saved zip / insurerId / planId
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
