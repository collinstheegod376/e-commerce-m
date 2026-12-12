import 'server-only'
import { prisma } from '@/lib/prisma'
import {
  normalizeHex,
  parseProductColors,
  resolveColorHex,
  resolvePrimaryImageForColor,
} from '@/lib/product-colors'

/**
 * Exact cart contract published by Agent 3 and consumed by Agent 4 (checkout/initialize).
 */
export interface CartLineProduct {
  id: string
  slug: string
  name: string
  image: string | null
}

export interface CartColorVariantOption {
  variantId: string
  color: string
  colorHex: string
  stockQty: number | null
  image: string | null
}

export interface CartLineItem {
  id: string
  variantId: string
  qty: number
  size: string
  color: string
  colorHex: string | null
  availableColorVariants: CartColorVariantOption[]
  unitPriceKobo: number
  stockQty: number | null
  product: CartLineProduct
}

export interface CartResponse {
  items: CartLineItem[]
  subtotalKobo: number
}

export interface ResolvedVariant {
  variantId: string
  size: string
  color: string
  colorHex: string | null
  sku: string | null
  stockQty: number | null
  unitPriceKobo: number
  product: {
    id: string
    slug: string
    name: string
    active: boolean
    image: string | null
  }
}

/**
 * Fast read-only aggregate of active cart item quantities without writes or deep joins.
 */
export async function getCartCount(userId: string): Promise<number> {
  const result = await prisma.cartItem.aggregate({
    where: {
      cart: { userId },
      variant: { product: { active: true } },
    },
    _sum: { qty: true },
  })
  return result._sum.qty ?? 0
}

/**
 * Fetches the user's cart (read-only) and formats it to the exact API contract.
 */
export async function getCartResponse(userId: string): Promise<CartResponse> {
  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      items: {
        orderBy: { id: 'asc' },
        include: {
          variant: {
            include: {
              product: {
                select: {
                  id: true,
                  slug: true,
                  name: true,
                  priceKobo: true,
                  images: true,
                  colors: true,
                  active: true,
                  variants: {
                    orderBy: { id: 'asc' },
                    select: {
                      id: true,
                      size: true,
                      color: true,
                      colorHex: true,
                      stockQty: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  })

  if (!cart) {
    return { items: [], subtotalKobo: 0 }
  }

  const items: CartLineItem[] = cart.items
    .filter((item) => item.variant.product.active)
    .map((item) => {
      const parsedColors = parseProductColors(item.variant.product.colors)
      const color = item.variant.color ?? ''
      const colorHex = resolveColorHex(parsedColors, color, item.variant.colorHex)
      const availableColorVariants: CartColorVariantOption[] = item.variant.product.variants
        .filter((v) => v.size === item.variant.size && v.color.trim().length > 0)
        .map((v) => ({
          variantId: v.id,
          color: v.color,
          colorHex:
            resolveColorHex(parsedColors, v.color, v.colorHex) ??
            normalizeHex(v.colorHex, '#1e293b'),
          stockQty: v.stockQty,
          image: resolvePrimaryImageForColor(
            item.variant.product.images,
            parsedColors,
            v.color,
          ),
        }))

      return {
        id: item.id,
        variantId: item.variantId,
        qty: item.qty,
        size: item.variant.size,
        color,
        colorHex,
        availableColorVariants,
        unitPriceKobo: item.variant.product.priceKobo,
        stockQty: item.variant.stockQty,
        product: {
          id: item.variant.product.id,
          slug: item.variant.product.slug,
          name: item.variant.product.name,
          image: resolvePrimaryImageForColor(
            item.variant.product.images,
            parsedColors,
            color,
          ),
        },
      }
    })

  const subtotalKobo = items.reduce(
    (sum, item) => sum + item.unitPriceKobo * item.qty,
    0,
  )

  return { items, subtotalKobo }
}

/**
 * Resolves a single variantId to its product, size, color, stock, and authoritative kobo price.
 * Published by Agent 3 for Agent 4 checkout & order-item snapshotting.
 */
export async function resolveVariant(variantId: string): Promise<ResolvedVariant | null> {
  const variant = await prisma.productVariant.findUnique({
    where: { id: variantId },
    include: {
      product: {
        select: {
          id: true,
          slug: true,
          name: true,
          priceKobo: true,
          active: true,
          images: true,
          colors: true,
        },
      },
    },
  })

  if (!variant) return null

  const parsedColors = parseProductColors(variant.product.colors)
  const color = variant.color ?? ''

  return {
    variantId: variant.id,
    size: variant.size,
    color,
    colorHex: resolveColorHex(parsedColors, color, variant.colorHex),
    sku: variant.sku,
    stockQty: variant.stockQty,
    unitPriceKobo: variant.product.priceKobo,
    product: {
      id: variant.product.id,
      slug: variant.product.slug,
      name: variant.product.name,
      active: variant.product.active,
      image: resolvePrimaryImageForColor(variant.product.images, parsedColors, color),
    },
  }
}

/**
 * Batch resolves variantIds for checkout/order creation.
 */
export async function resolveVariants(variantIds: string[]): Promise<Map<string, ResolvedVariant>> {
  if (!variantIds.length) return new Map()
  const variants = await prisma.productVariant.findMany({
    where: { id: { in: variantIds } },
    include: {
      product: {
        select: {
          id: true,
          slug: true,
          name: true,
          priceKobo: true,
          active: true,
          images: true,
          colors: true,
        },
      },
    },
  })

  const map = new Map<string, ResolvedVariant>()
  for (const v of variants) {
    const parsedColors = parseProductColors(v.product.colors)
    const color = v.color ?? ''
    map.set(v.id, {
      variantId: v.id,
      size: v.size,
      color,
      colorHex: resolveColorHex(parsedColors, color, v.colorHex),
      sku: v.sku,
      stockQty: v.stockQty,
      unitPriceKobo: v.product.priceKobo,
      product: {
        id: v.product.id,
        slug: v.product.slug,
        name: v.product.name,
        active: v.product.active,
        image: resolvePrimaryImageForColor(v.product.images, parsedColors, color),
      },
    })
  }
  return map
}
