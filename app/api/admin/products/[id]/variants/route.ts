import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireApiAdmin } from '@/lib/auth'
import { ApiError, handleRouteError } from '@/lib/http'
import { revalidateCatalog } from '@/lib/catalog-cache'

const createVariantSchema = z.object({
  size: z.string().trim().min(1, 'Size is required').max(40),
  color: z.string().trim().max(60).optional().default(''),
  colorHex: z.string().trim().max(20).nullable().optional(),
  sku: z.string().trim().max(80).nullable().optional(),
  stockQty: z.number().int().min(0).nullable().optional(),
})

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await requireApiAdmin()
    const { id: productId } = await context.params
    const body = createVariantSchema.parse(await request.json())

    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, slug: true },
    })

    if (!product) {
      throw new ApiError(404, 'Product not found.', 'NOT_FOUND')
    }

    const variant = await prisma.productVariant.create({
      data: {
        productId,
        size: body.size,
        color: body.color ?? '',
        colorHex: body.colorHex && body.colorHex.length > 0 ? body.colorHex : null,
        sku: body.sku && body.sku.length > 0 ? body.sku : null,
        stockQty: body.stockQty === undefined ? null : body.stockQty,
      },
    })

    revalidateCatalog(product.slug)

    return NextResponse.json({ variant }, { status: 201 })
  } catch (err) {
    return handleRouteError(err, 'admin/products/[id]/variants:POST')
  }
}
