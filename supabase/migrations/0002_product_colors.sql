-- Migration 0002: Add product color swatches, per-color images, Size+Color stock tracking, and OrderItem color snapshots.
-- Run this once in Supabase Dashboard -> SQL Editor (as postgres owner).

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS colors JSONB;

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS color TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS color_hex TEXT;

DROP INDEX IF EXISTS public.product_variants_product_id_size_key;

CREATE UNIQUE INDEX IF NOT EXISTS product_variants_product_id_size_color_key
  ON public.product_variants (product_id, size, color);

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS color_snap TEXT,
  ADD COLUMN IF NOT EXISTS color_hex_snap TEXT;
