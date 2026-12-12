import { NextResponse } from 'next/server'
import { getCachedProductBySlug } from '@/lib/catalog-cache'
import { handleRouteError, jsonError } from '@/lib/http'

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params

    const cached = await getCachedProductBySlug(slug)

    if (!cached) {
      return jsonError(404, 'Product not found.', 'NOT_FOUND')
    }

    const product = {
      ...cached,
      variants: cached.variants.map(({ id, size, sku, stockQty }) => ({
        id,
        size,
        sku,
        stockQty,
      })),
    }

    return NextResponse.json({ product })
  } catch (err) {
    return handleRouteError(err, 'products/[slug]:GET')
  }
}
