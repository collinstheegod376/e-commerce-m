import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { requireApiUser } from '@/lib/auth'
import { getCartResponse } from '@/lib/cart'
import { ApiError, handleRouteError } from '@/lib/http'

const patchItemSchema = z
  .object({
    qty: z
      .number()
      .int()
      .min(0, 'Quantity cannot be negative')
      .max(50, 'Maximum 50 per item')
      .optional(),
    variantId: z.string().trim().min(1, 'Variant ID cannot be empty').optional(),
  })
  .refine((data) => data.qty !== undefined || data.variantId !== undefined, {
    message: 'Provide qty or variantId to update.',
  })

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireApiUser()
    const { id } = await context.params
    const body = patchItemSchema.parse(await request.json())

    await prisma.$transaction(async (tx) => {
      const existing = await tx.cartItem.findFirst({
        where: {
          id,
          cart: { userId: user.id },
        },
        include: {
          variant: {
            include: {
              product: { select: { active: true } },
            },
          },
        },
      })

      if (!existing) {
        throw new ApiError(404, 'Cart item not found.', 'NOT_FOUND')
      }

      if (body.qty === 0) {
        await tx.cartItem.delete({ where: { id: existing.id } })
        return
      }

      // Live variant/color switch with auto-merge when target variant already exists in cart
      if (body.variantId && body.variantId !== existing.variantId) {
        const targetVariant = await tx.productVariant.findUnique({
          where: { id: body.variantId },
          include: { product: true },
        })

        if (!targetVariant) {
          throw new ApiError(404, 'Target variant not found.', 'VARIANT_NOT_FOUND')
        }

        if (!targetVariant.product.active) {
          throw new ApiError(400, 'This product is no longer active.', 'PRODUCT_INACTIVE')
        }

        if (targetVariant.stockQty !== null && targetVariant.stockQty <= 0) {
          const label = targetVariant.color
            ? `${targetVariant.size} · ${targetVariant.color}`
            : targetVariant.size
          throw new ApiError(400, `Selected option (${label}) is out of stock.`, 'OUT_OF_STOCK')
        }

        const duplicate = await tx.cartItem.findUnique({
          where: {
            cartId_variantId: {
              cartId: existing.cartId,
              variantId: targetVariant.id,
            },
          },
        })

        if (duplicate) {
          let mergedQty = (body.qty ?? existing.qty) + duplicate.qty
          if (targetVariant.stockQty !== null) {
            mergedQty = Math.min(mergedQty, targetVariant.stockQty)
          }
          mergedQty = Math.max(1, Math.min(50, mergedQty))

          await tx.cartItem.update({
            where: { id: duplicate.id },
            data: { qty: mergedQty },
          })
          await tx.cartItem.delete({
            where: { id: existing.id },
          })
          return
        }

        let nextQty = body.qty ?? existing.qty
        if (targetVariant.stockQty !== null) {
          nextQty = Math.min(nextQty, targetVariant.stockQty)
        }
        nextQty = Math.max(1, Math.min(50, nextQty))

        await tx.cartItem.update({
          where: { id: existing.id },
          data: {
            variantId: targetVariant.id,
            qty: nextQty,
          },
        })
        return
      }

      if (body.qty === undefined) {
        return
      }

      if (!existing.variant.product.active) {
        throw new ApiError(400, 'This product is no longer active.', 'PRODUCT_INACTIVE')
      }

      if (existing.variant.stockQty !== null && body.qty > existing.variant.stockQty) {
        throw new ApiError(
          400,
          `Only ${existing.variant.stockQty} left in stock for size ${existing.variant.size}.`,
          'INSUFFICIENT_STOCK',
        )
      }

      await tx.cartItem.update({
        where: { id: existing.id },
        data: { qty: body.qty },
      })
    })

    const cart = await getCartResponse(user.id)
    return NextResponse.json(cart)
  } catch (err) {
    return handleRouteError(err, 'cart/items/[id]:PATCH')
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireApiUser()
    const { id } = await context.params

    const deleted = await prisma.cartItem.deleteMany({
      where: {
        id,
        cart: { userId: user.id },
      },
    })

    if (deleted.count === 0) {
      throw new ApiError(404, 'Cart item not found.', 'NOT_FOUND')
    }

    const cart = await getCartResponse(user.id)
    return NextResponse.json(cart)
  } catch (err) {
    return handleRouteError(err, 'cart/items/[id]:DELETE')
  }
}
