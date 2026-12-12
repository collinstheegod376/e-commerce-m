import 'server-only'
import { unstable_cache, revalidateTag } from 'next/cache'
import { prisma } from '@/lib/prisma'

export const CATALOG_CACHE_TAG = 'catalog'

const CATALOG_REVALIDATE_SECONDS = 60

const variantSelect = {
  id: true,
  size: true,
  color: true,
  colorHex: true,
  sku: true,
  stockQty: true,
} as const

export const getCachedActiveProducts = unstable_cache(
  async () =>
    prisma.product.findMany({
      where: { active: true },
      orderBy: { createdAt: 'asc' },
      include: {
        variants: {
          orderBy: { id: 'asc' },
          select: variantSelect,
        },
      },
    }),
  ['catalog-active-products'],
  {
    tags: [CATALOG_CACHE_TAG],
    revalidate: CATALOG_REVALIDATE_SECONDS,
  },
)

export function getCachedProductBySlug(slug: string) {
  return unstable_cache(
    async () =>
      prisma.product.findFirst({
        where: { slug, active: true },
        include: {
          variants: {
            orderBy: { id: 'asc' },
            select: variantSelect,
          },
        },
      }),
    ['catalog-product-by-slug', slug],
    {
      tags: [CATALOG_CACHE_TAG, `product:${slug}`],
      revalidate: CATALOG_REVALIDATE_SECONDS,
    },
  )()
}

export function revalidateCatalog(slug?: string): void {
  try {
    revalidateTag(CATALOG_CACHE_TAG)
    if (slug) {
      revalidateTag(`product:${slug}`)
    }
  } catch {
    // No-op if invoked outside a Next.js request lifecycle
  }
}
