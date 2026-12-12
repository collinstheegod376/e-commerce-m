import { NextResponse, type NextRequest } from 'next/server'
import { requireApiAdmin } from '@/lib/auth'
import { getPaymentOutcomes, parseRevenueRange } from '@/lib/admin-analytics'
import { handleRouteError } from '@/lib/http'

export async function GET(request: NextRequest) {
  try {
    await requireApiAdmin()
    const rangeParam = request.nextUrl.searchParams.get('range')
    const range = rangeParam ? parseRevenueRange(rangeParam) : 'all'
    const payments = await getPaymentOutcomes(range)
    return NextResponse.json(payments)
  } catch (err) {
    return handleRouteError(err, 'admin/stats/payments:GET')
  }
}
