import { NextResponse, type NextRequest } from 'next/server'
import { requireApiAdmin } from '@/lib/auth'
import {
  getAdminOverviewBundle,
  getOverviewStats,
  parseRevenueRange,
} from '@/lib/admin-analytics'
import { handleRouteError } from '@/lib/http'

export async function GET(request: NextRequest) {
  try {
    await requireApiAdmin()
    const rangeParam = request.nextUrl.searchParams.get('range')
    const range = parseRevenueRange(rangeParam ?? '30d')
    const bundle = request.nextUrl.searchParams.get('bundle') === '1'

    if (bundle) {
      const data = await getAdminOverviewBundle(range)
      return NextResponse.json(data)
    }

    const stats = await getOverviewStats(rangeParam ? range : 'all')
    return NextResponse.json(stats)
  } catch (err) {
    return handleRouteError(err, 'admin/stats/overview:GET')
  }
}
