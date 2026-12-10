/**
 * Shared types and helpers for Maison Kriss product color options and per-color photography.
 *
 * Stored in `Product.colors` (Json?):
 *   Array<{ name: string; hex: string; images: string[] }>
 *
 * `ProductVariant.color` stores the matching color name (or "" for legacy/single-color products)
 * and `ProductVariant.colorHex` stores the hex swatch for instant rendering.
 */

export interface ProductColorOption {
  name: string
  hex: string
  images: string[]
}

export function normalizeHex(hex: string | null | undefined, fallback = '#01121a'): string {
  if (!hex) return fallback
  const trimmed = hex.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed) || /^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    return trimmed.toLowerCase()
  }
  return fallback
}

/**
 * Safely parses `Product.colors` JSON from Prisma into a clean array of ProductColorOption.
 */
export function parseProductColors(raw: unknown): ProductColorOption[] {
  if (!Array.isArray(raw)) return []
  const result: ProductColorOption[] = []
  const seen = new Set<string>()

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const obj = entry as Record<string, unknown>
    const name = typeof obj.name === 'string' ? obj.name.trim() : ''
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    const hex = normalizeHex(typeof obj.hex === 'string' ? obj.hex : null, '#1e293b')
    const images = Array.isArray(obj.images)
      ? obj.images
          .filter((img): img is string => typeof img === 'string' && img.trim().length > 0)
          .map((img) => img.trim())
      : []

    result.push({ name, hex, images })
  }

  return result
}

/**
 * Resolves the image list to display for a product when a specific color is selected.
 * Falls back to `product.images` if no color is selected or the selected color has no images.
 */
export function resolveImagesForColor(
  defaultImages: string[],
  colors: ProductColorOption[],
  selectedColor: string | null | undefined,
): string[] {
  if (!selectedColor || !selectedColor.trim() || colors.length === 0) {
    return defaultImages
  }
  const target = selectedColor.trim().toLowerCase()
  const match = colors.find((c) => c.name.toLowerCase() === target)
  if (match && match.images.length > 0) {
    return match.images
  }
  return defaultImages
}

/**
 * Resolves the primary thumbnail image URL for a specific color (e.g. in Cart / Cards).
 */
export function resolvePrimaryImageForColor(
  defaultImages: string[],
  colors: ProductColorOption[],
  selectedColor: string | null | undefined,
): string | null {
  const imgs = resolveImagesForColor(defaultImages, colors, selectedColor)
  return imgs[0] ?? defaultImages[0] ?? null
}

/**
 * Finds the hex code for a color name from `Product.colors` or falls back to variant colorHex.
 */
export function resolveColorHex(
  colors: ProductColorOption[],
  colorName: string | null | undefined,
  fallbackHex?: string | null,
): string | null {
  if (!colorName || !colorName.trim()) return null
  const target = colorName.trim().toLowerCase()
  const match = colors.find((c) => c.name.toLowerCase() === target)
  if (match) return match.hex
  return fallbackHex ? normalizeHex(fallbackHex) : null
}
