'use client'

import {
  normalizeHex,
  parseProductColors,
  type ProductColorOption,
} from '@/lib/product-colors'

export interface StorefrontVariant {
  id: string
  size: string
  color?: string
  colorHex?: string | null
  sku: string | null
  stockQty: number | null
}

/**
 * Derives the deduplicated list of color options for a product from its
 * `product.colors` JSON and any non-empty `variant.color` values.
 */
export function deriveAvailableColors(
  colorsRaw: unknown,
  variants: StorefrontVariant[],
): ProductColorOption[] {
  const parsed = parseProductColors(colorsRaw)
  const seen = new Set(parsed.map((c) => c.name.toLowerCase()))
  const result: ProductColorOption[] = [...parsed]

  for (const v of variants) {
    const name = (v.color ?? '').trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push({
      name,
      hex: normalizeHex(v.colorHex, '#1e293b'),
      images: [],
    })
  }

  return result
}

/**
 * Filters a product's variants to those matching the selected color.
 * Falls back to all variants if no color is selected or if the product's
 * variants don't use per-color rows (legacy single-color products).
 */
export function getVariantsForColor(
  variants: StorefrontVariant[],
  selectedColor: string | null,
): StorefrontVariant[] {
  if (!selectedColor || !selectedColor.trim()) {
    return variants
  }
  const hasAnyColoredVariant = variants.some((v) => Boolean(v.color && v.color.trim()))
  if (!hasAnyColoredVariant) {
    return variants
  }
  const target = selectedColor.trim().toLowerCase()
  return variants.filter((v) => (v.color ?? '').trim().toLowerCase() === target)
}

/**
 * Picks the best default color for a product: first color with an in-stock
 * variant, otherwise the first available color (or null for legacy products).
 */
export function pickInitialColor(
  availableColors: ProductColorOption[],
  variants: StorefrontVariant[],
): string | null {
  if (availableColors.length === 0) return null
  for (const color of availableColors) {
    const matching = getVariantsForColor(variants, color.name)
    if (matching.some((v) => v.stockQty === null || v.stockQty > 0)) {
      return color.name
    }
  }
  return availableColors[0].name
}

/**
 * Picks the best variant for a color, optionally preserving `preferredSize`
 * when available and in stock.
 */
export function pickVariantForColor(
  variants: StorefrontVariant[],
  selectedColor: string | null,
  preferredSize?: string | null,
): StorefrontVariant | null {
  const pool = getVariantsForColor(variants, selectedColor)
  if (pool.length === 0) return null

  if (preferredSize) {
    const sameSizeInStock = pool.find(
      (v) =>
        v.size.toLowerCase() === preferredSize.toLowerCase() &&
        (v.stockQty === null || v.stockQty > 0),
    )
    if (sameSizeInStock) return sameSizeInStock
  }

  return pool.find((v) => v.stockQty === null || v.stockQty > 0) ?? pool[0] ?? null
}

interface SizeSelectorProps {
  variants: StorefrontVariant[]
  selectedId: string | null
  onSelect: (variantId: string) => void
  compact?: boolean
}

export function getStockLabel(stockQty: number | null): {
  text: string | null
  tone: 'out' | 'low' | 'ok'
} {
  if (stockQty === null) return { text: null, tone: 'ok' }
  if (stockQty <= 0) return { text: 'Out of stock', tone: 'out' }
  if (stockQty < 5) return { text: `Only ${stockQty} left`, tone: 'low' }
  return { text: null, tone: 'ok' }
}

export function SizeSelector({
  variants,
  selectedId,
  onSelect,
  compact = false,
}: SizeSelectorProps) {
  const selectedVariant = variants.find((v) => v.id === selectedId) ?? null
  const stockInfo = selectedVariant ? getStockLabel(selectedVariant.stockQty) : null

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {variants.map((variant) => {
          const outOfStock = variant.stockQty !== null && variant.stockQty <= 0
          const isSelected = variant.id === selectedId
          return (
            <button
              key={variant.id}
              type="button"
              disabled={outOfStock}
              onClick={() => onSelect(variant.id)}
              className={[
                'rounded-md border transition-all duration-200 text-xs font-bold uppercase tracking-[0.08em] active:scale-95',
                compact ? 'px-2.5 py-1.5' : 'px-4 py-2.5',
                outOfStock
                  ? 'border-white/10 bg-[#01121a]/60 text-slate-600 line-through cursor-not-allowed'
                  : isSelected
                    ? 'border-[#ff660c] bg-[#ff660c] text-[#01121a] shadow-[0_0_12px_rgba(255,102,12,0.35)]'
                    : 'border-white/15 bg-[#01121a] text-slate-200 hover:border-[#ff660c] hover:text-[#ff660c]',
              ].join(' ')}
              title={
                outOfStock
                  ? 'Out of stock'
                  : variant.stockQty !== null && variant.stockQty < 5
                    ? `Only ${variant.stockQty} left`
                    : `Size ${variant.size}`
              }
            >
              {variant.size}
            </button>
          )
        })}
      </div>

      {stockInfo?.text ? (
        <p
          className={
            stockInfo.tone === 'out'
              ? 'text-xs font-semibold text-red-400'
              : 'text-xs font-semibold text-[#ff660c]'
          }
        >
          {stockInfo.text}
        </p>
      ) : null}
    </div>
  )
}
