import { NextResponse, type NextRequest } from 'next/server'
import { requireApiAdmin } from '@/lib/auth'
import { getTopProducts, parseRevenueRange } from '@/lib/admin-analytics'
import { handleRouteError } from '@/lib/http'

export async function GET(request: NextRequest) {
  try {
    await requireApiAdmin()
    const rangeParam = request.nextUrl.searchParams.get('range')
    const range = rangeParam ? parseRevenueRange(rangeParam) : 'all'
    const products = await getTopProducts(10, range)
    return NextResponse.json(products)
  } catch (err) {
    return handleRouteError(err, 'admin/stats/products:GET')
  }
}
