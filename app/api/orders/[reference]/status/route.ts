import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireApiUser } from '@/lib/auth'
import { isPaystackConfigured, verifyPaystackTransaction } from '@/lib/paystack'
import { notifier } from '@/lib/notifier'
import { emails } from '@/lib/emails'
import { handleRouteError, jsonError } from '@/lib/http'
import { REALIZED_REVENUE_STATUSES } from '@/lib/order-status'
import { revalidateCatalog } from '@/lib/catalog-cache'

const PAID_OR_POST_PAID_STATUSES: string[] = [
  ...REALIZED_REVENUE_STATUSES,
  'refunded',
]

/**
 * GET /api/orders/[reference]/status -> { status }
 * Includes live Paystack verify fallback when an order is still pending.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ reference: string }> },
) {
  try {
    const user = await requireApiUser()
    const { reference } = await context.params

    const order = await prisma.order.findUnique({
      where: { reference },
      include: {
        user: { select: { name: true, email: true, phone: true } },
        items: true,
      },
    })

    if (!order) {
      return jsonError(404, 'Order not found.', 'NOT_FOUND')
    }

    if (order.userId !== user.id && user.role !== 'admin') {
      return jsonError(403, 'You do not have access to this order.', 'FORBIDDEN')
    }

    if (PAID_OR_POST_PAID_STATUSES.includes(order.status)) {
      return NextResponse.json({ status: order.status })
    }

    if (order.status === 'pending' && isPaystackConfigured()) {
      const refToVerify = order.paystackRef || order.reference
      try {
        const verified = await verifyPaystackTransaction(refToVerify)
        if (
          verified &&
          verified.status === 'success' &&
          verified.amount === order.totalKobo &&
          verified.currency.toUpperCase() === 'NGN'
        ) {
          const eventId = `verify.success:${verified.id ?? refToVerify}`
          const paidAt = verified.paidAt ? new Date(verified.paidAt) : new Date()

          try {
            const txResult = await prisma.$transaction(async (tx) => {
              await tx.paymentEvent.create({
                data: {
                  paystackEventId: eventId,
                  orderId: order.id,
                  type: 'verify.charge.success',
                  payload: verified.raw as Prisma.InputJsonValue,
                },
              })

              const claim = await tx.order.updateMany({
                where: {
                  id: order.id,
                  status: { notIn: PAID_OR_POST_PAID_STATUSES },
                },
                data: {
                  status: 'paid',
                  paidAt,
                  paystackRef: refToVerify,
                },
              })

              if (claim.count !== 1) {
                const current = await tx.order.findUnique({
                  where: { id: order.id },
                  select: { status: true },
                })
                return { alreadyProcessed: true as const, status: current?.status ?? 'paid' }
              }

              const updated = await tx.order.findUniqueOrThrow({
                where: { id: order.id },
                include: {
                  user: { select: { name: true, email: true, phone: true } },
                  items: true,
                },
              })

              for (const item of updated.items) {
                await tx.$executeRaw`
                  UPDATE public.product_variants
                  SET stock_qty = GREATEST(stock_qty - ${item.qty}, 0)
                  WHERE id = ${item.variantId}
                    AND stock_qty IS NOT NULL
                `
              }

              const userCart = await tx.cart.findUnique({
                where: { userId: order.userId },
                select: { id: true },
              })
              if (userCart) {
                await tx.cartItem.deleteMany({ where: { cartId: userCart.id } })
              }

              return { alreadyProcessed: false as const, order: updated }
            })

            if (txResult.alreadyProcessed) {
              return NextResponse.json({ status: txResult.status })
            }

            revalidateCatalog()

            await Promise.allSettled([
              notifier.notifyPaidOrder(txResult.order),
              emails.sendReceipt(txResult.order),
            ])
            return NextResponse.json({ status: 'paid' })
          } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
              const latest = await prisma.order.findUnique({
                where: { id: order.id },
                select: { status: true },
              })
              return NextResponse.json({ status: latest?.status ?? order.status })
            }
            throw e
          }
        } else if (verified && (verified.status === 'failed' || verified.status === 'abandoned')) {
          const failedClaim = await prisma.order.updateMany({
            where: {
              id: order.id,
              status: 'pending',
              ...(order.paystackRef ? { paystackRef: order.paystackRef } : {}),
            },
            data: { status: verified.status },
          })
          if (failedClaim.count === 1) {
            return NextResponse.json({ status: verified.status })
          }
          const latest = await prisma.order.findUnique({
            where: { id: order.id },
            select: { status: true },
          })
          return NextResponse.json({ status: latest?.status ?? order.status })
        }
      } catch (verifyErr) {
        console.warn('[orders/status] Paystack verify fallback skipped:', verifyErr)
      }
    }

    return NextResponse.json({ status: order.status })
  } catch (err) {
    return handleRouteError(err, 'orders/[reference]/status:GET')
  }
}
