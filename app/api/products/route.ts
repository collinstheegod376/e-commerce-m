import { NextResponse } from 'next/server'
import { getCachedActiveProducts } from '@/lib/catalog-cache'
import { handleRouteError } from '@/lib/http'

export async function GET() {
  try {
    const cachedProducts = await getCachedActiveProducts()
    const products = cachedProducts.map((product) => ({
      ...product,
      variants: product.variants.map(({ id, size, sku, stockQty }) => ({
        id,
        size,
        sku,
        stockQty,
      })),
    }))

    return NextResponse.json({ products })
  } catch (err) {
    return handleRouteError(err, 'products:GET')
  }
}
