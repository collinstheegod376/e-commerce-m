-- Add JSONB images gallery column to editorial pages (e.g. /story)
-- Safe to run multiple times (idempotent)
ALTER TABLE pages
  ADD COLUMN IF NOT EXISTS images JSONB NOT NULL DEFAULT '[]'::jsonb;
