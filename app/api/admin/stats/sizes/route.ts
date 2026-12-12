import { NextResponse, type NextRequest } from 'next/server'
import { requireApiAdmin } from '@/lib/auth'
import {
  getColorDistribution,
  getSizeDistribution,
  parseRevenueRange,
} from '@/lib/admin-analytics'
import { handleRouteError } from '@/lib/http'

export async function GET(request: NextRequest) {
  try {
    await requireApiAdmin()
    const rangeParam = request.nextUrl.searchParams.get('range')
    const range = rangeParam ? parseRevenueRange(rangeParam) : 'all'
    const includeColors = request.nextUrl.searchParams.get('includeColors') === '1'

    if (includeColors) {
      const [sizes, colors] = await Promise.all([
        getSizeDistribution(range),
        getColorDistribution(range),
      ])
      return NextResponse.json({ sizes, colors })
    }

    const sizes = await getSizeDistribution(range)
    return NextResponse.json(sizes)
  } catch (err) {
    return handleRouteError(err, 'admin/stats/sizes:GET')
  }
}
