import 'server-only'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { REALIZED_REVENUE_STATUSES } from '@/lib/order-status'

const REALIZED_REVENUE_SET = new Set<string>(REALIZED_REVENUE_STATUSES)

export const ANALYTICS_TIMEZONE = 'Africa/Lagos'
export const STALE_PENDING_MINUTES = 30

const LAGOS_OFFSET_MS = 60 * 60 * 1000 // WAT = UTC+1 (no DST)

export type RevenueRange = '7d' | '30d' | '90d' | 'all'

export interface PeriodDeltas {
  revenuePct: number | null
  ordersPct: number | null
  aovPct: number | null
  newUsersPct: number | null
  successRatePts: number | null
}

export interface OverviewStats {
  range: RevenueRange
  revenue: number // net realized revenue in kobo (total_kobo, excludes refunded/cancelled)
  merchandiseRevenue: number // subtotal_kobo
  shippingRevenue: number // shipping_kobo
  refundedRevenue: number // kobo
  refundedOrders: number
  cancelledOrders: number
  orders: number // realized revenue orders count in range
  users: number // total customer accounts (excluding admins)
  newUsers: number // new customer accounts in range
  aov: number // average order value in kobo
  successRate: number // 0..100 percentage (treats pending > 30m as abandoned)
  deltas: PeriodDeltas
}

export interface RevenuePoint {
  date: string
  revenueKobo: number
  orders: number
}

export interface TopProductStat {
  productId: string
  name: string
  qtySold: number
  revenueKobo: number
  orderCount: number
}

export interface SizeStat {
  size: string
  qtySold: number
  sharePct: number
}

export interface ColorStat {
  color: string
  colorHex: string | null
  qtySold: number
  revenueKobo: number
  sharePct: number
}

export interface PaymentOutcomeStats {
  paid: number
  failed: number
  abandoned: number // includes explicit abandoned + pending > STALE_PENDING_MINUTES
  pending: number // live pending within STALE_PENDING_MINUTES
  refunded: number
  cancelled: number
}

export interface FulfillmentPipelineStats {
  paid: number
  waiting_confirmation: number
  confirmed: number
  sent_out: number
  delivered: number // includes legacy 'fulfilled'
  needsAction: number // paid + waiting_confirmation + confirmed
}

export interface CustomerHealthStats {
  totalCustomers: number
  newCustomersInRange: number
  payingCustomers: number
  repeatCustomers: number
  buyerConversionRate: number // 0..100
  repeatCustomerRate: number // 0..100
}

export interface ActiveCartStats {
  activeCarts: number
  totalUnits: number
  potentialRevenueKobo: number
}

export interface LowStockAlert {
  variantId: string
  productId: string
  productName: string
  productSlug: string
  size: string
  color: string
  colorHex: string | null
  sku: string | null
  stockQty: number
}

export interface AdminOverviewBundle {
  range: RevenueRange
  overview: OverviewStats
  revenueSeries: RevenuePoint[]
  paymentOutcomes: PaymentOutcomeStats
  fulfillment: FulfillmentPipelineStats
  customerHealth: CustomerHealthStats
  activeCarts: ActiveCartStats
  topProducts: TopProductStat[]
  sizes: SizeStat[]
  colors: ColorStat[]
}

export function parseRevenueRange(raw: string | null | undefined): RevenueRange {
  if (raw === '7d' || raw === '30d' || raw === '90d' || raw === 'all') return raw
  return '30d'
}

function toLagosDateKey(date: Date): string {
  return new Date(date.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10)
}

function lagosMidnightUtc(dateKey: string): Date {
  // dateKey is YYYY-MM-DD in Africa/Lagos (UTC+1)
  return new Date(`${dateKey}T00:00:00.000+01:00`)
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const base = new Date(`${dateKey}T00:00:00.000Z`)
  base.setUTCDate(base.getUTCDate() + deltaDays)
  return base.toISOString().slice(0, 10)
}

export interface RangeWindow {
  days: number | null
  startKey: string | null
  endKey: string
  currentStart: Date | null
  currentEnd: Date
  prevStart: Date | null
  prevEnd: Date | null
}

export function getRangeWindow(range: RevenueRange, now = new Date()): RangeWindow {
  const todayKey = toLagosDateKey(now)
  const tomorrowKey = addDaysToDateKey(todayKey, 1)
  const currentEnd = lagosMidnightUtc(tomorrowKey)

  if (range === 'all') {
    return {
      days: null,
      startKey: null,
      endKey: todayKey,
      currentStart: null,
      currentEnd,
      prevStart: null,
      prevEnd: null,
    }
  }

  const daysMap: Record<Exclude<RevenueRange, 'all'>, number> = {
    '7d': 7,
    '30d': 30,
    '90d': 90,
  }
  const days = daysMap[range]
  const startKey = addDaysToDateKey(todayKey, -(days - 1))
  const prevStartKey = addDaysToDateKey(startKey, -days)

  return {
    days,
    startKey,
    endKey: todayKey,
    currentStart: lagosMidnightUtc(startKey),
    currentEnd,
    prevStart: lagosMidnightUtc(prevStartKey),
    prevEnd: lagosMidnightUtc(startKey),
  }
}

function computePctDelta(current: number, previous: number): number | null {
  if (previous <= 0) {
    return current > 0 ? 100 : null
  }
  return Math.round(((current - previous) / previous) * 1000) / 10
}

function roundOneDecimal(val: number): number {
  return Math.round(val * 10) / 10
}

interface OrderAggRow {
  paid_revenue: bigint | number | null
  merchandise_revenue: bigint | number | null
  shipping_revenue: bigint | number | null
  refunded_revenue: bigint | number | null
  paid_orders: bigint | number | null
  refunded_orders: bigint | number | null
  cancelled_orders: bigint | number | null
  settled_attempts: bigint | number | null
}

async function queryOrderAggregates(
  start: Date | null,
  end: Date,
  staleCutoff: Date,
): Promise<OrderAggRow> {
  const dateFilter = start
    ? Prisma.sql`AND COALESCE(paid_at, created_at) >= ${start} AND COALESCE(paid_at, created_at) < ${end}`
    : Prisma.empty

  const rows = await prisma.$queryRaw<OrderAggRow[]>(Prisma.sql`
    SELECT
      COALESCE(SUM(CASE WHEN status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled') THEN total_kobo ELSE 0 END), 0) AS paid_revenue,
      COALESCE(SUM(CASE WHEN status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled') THEN subtotal_kobo ELSE 0 END), 0) AS merchandise_revenue,
      COALESCE(SUM(CASE WHEN status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled') THEN shipping_kobo ELSE 0 END), 0) AS shipping_revenue,
      COALESCE(SUM(CASE WHEN status = 'refunded' THEN total_kobo ELSE 0 END), 0) AS refunded_revenue,
      COUNT(*) FILTER (WHERE status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled')) AS paid_orders,
      COUNT(*) FILTER (WHERE status = 'refunded') AS refunded_orders,
      COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled_orders,
      COUNT(*) FILTER (
        WHERE status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled', 'failed', 'abandoned')
           OR (status = 'pending' AND created_at < ${staleCutoff})
      ) AS settled_attempts
    FROM orders
    WHERE 1 = 1
      ${dateFilter}
  `)

  return (
    rows[0] ?? {
      paid_revenue: 0,
      merchandise_revenue: 0,
      shipping_revenue: 0,
      refunded_revenue: 0,
      paid_orders: 0,
      refunded_orders: 0,
      cancelled_orders: 0,
      settled_attempts: 0,
    }
  )
}

export async function getOverviewStats(range: RevenueRange = '30d'): Promise<OverviewStats> {
  const now = new Date()
  const window = getRangeWindow(range, now)
  const staleCutoff = new Date(now.getTime() - STALE_PENDING_MINUTES * 60 * 1000)

  const [currentAgg, prevAgg, totalCustomers, newCustomers, prevNewCustomers] =
    await Promise.all([
      queryOrderAggregates(window.currentStart, window.currentEnd, staleCutoff),
      window.prevStart && window.prevEnd
        ? queryOrderAggregates(window.prevStart, window.prevEnd, staleCutoff)
        : Promise.resolve(null),
      prisma.profile.count({ where: { role: 'customer' } }),
      window.currentStart
        ? prisma.profile.count({
            where: {
              role: 'customer',
              createdAt: { gte: window.currentStart, lt: window.currentEnd },
            },
          })
        : prisma.profile.count({ where: { role: 'customer' } }),
      window.prevStart && window.prevEnd
        ? prisma.profile.count({
            where: {
              role: 'customer',
              createdAt: { gte: window.prevStart, lt: window.prevEnd },
            },
          })
        : Promise.resolve(null),
    ])

  const revenue = Number(currentAgg.paid_revenue ?? 0)
  const merchandiseRevenue = Number(currentAgg.merchandise_revenue ?? 0)
  const shippingRevenue = Number(currentAgg.shipping_revenue ?? 0)
  const refundedRevenue = Number(currentAgg.refunded_revenue ?? 0)
  const orders = Number(currentAgg.paid_orders ?? 0)
  const refundedOrders = Number(currentAgg.refunded_orders ?? 0)
  const cancelledOrders = Number(currentAgg.cancelled_orders ?? 0)
  const settledAttempts = Number(currentAgg.settled_attempts ?? 0)
  const aov = orders > 0 ? Math.round(revenue / orders) : 0
  const successRate =
    settledAttempts > 0 ? roundOneDecimal((orders / settledAttempts) * 100) : 0

  let deltas: PeriodDeltas = {
    revenuePct: null,
    ordersPct: null,
    aovPct: null,
    newUsersPct: null,
    successRatePts: null,
  }

  if (prevAgg) {
    const prevRevenue = Number(prevAgg.paid_revenue ?? 0)
    const prevOrders = Number(prevAgg.paid_orders ?? 0)
    const prevSettled = Number(prevAgg.settled_attempts ?? 0)
    const prevAov = prevOrders > 0 ? Math.round(prevRevenue / prevOrders) : 0
    const prevSuccessRate =
      prevSettled > 0 ? roundOneDecimal((prevOrders / prevSettled) * 100) : 0

    deltas = {
      revenuePct: computePctDelta(revenue, prevRevenue),
      ordersPct: computePctDelta(orders, prevOrders),
      aovPct: computePctDelta(aov, prevAov),
      newUsersPct:
        prevNewCustomers !== null ? computePctDelta(newCustomers, prevNewCustomers) : null,
      successRatePts:
        prevSettled > 0 && settledAttempts > 0
          ? roundOneDecimal(successRate - prevSuccessRate)
          : null,
    }
  }

  return {
    range,
    revenue,
    merchandiseRevenue,
    shippingRevenue,
    refundedRevenue,
    refundedOrders,
    cancelledOrders,
    orders,
    users: totalCustomers,
    newUsers: newCustomers,
    aov,
    successRate,
    deltas,
  }
}

export function fillDailySeries(
  rows: Array<{ day_key: string; revenue: bigint | number | null; orders: bigint | number | null }>,
  range: RevenueRange,
  now = new Date(),
): RevenuePoint[] {
  const byDay = new Map<string, { revenueKobo: number; orders: number }>()
  for (const r of rows) {
    const key = String(r.day_key).slice(0, 10)
    byDay.set(key, {
      revenueKobo: Number(r.revenue ?? 0),
      orders: Number(r.orders ?? 0),
    })
  }

  const window = getRangeWindow(range, now)
  let startKey = window.startKey
  const endKey = window.endKey

  if (!startKey) {
    if (rows.length === 0) return []
    startKey = String(rows[0].day_key).slice(0, 10)
  }

  const points: RevenuePoint[] = []
  let cursor = startKey
  // Safety cap at 730 days for 'all' range to keep chart responsive
  let guard = 0
  while (cursor <= endKey && guard < 730) {
    const entry = byDay.get(cursor)
    points.push({
      date: cursor,
      revenueKobo: entry?.revenueKobo ?? 0,
      orders: entry?.orders ?? 0,
    })
    cursor = addDaysToDateKey(cursor, 1)
    guard += 1
  }

  return points
}

export async function getRevenueSeries(range: RevenueRange): Promise<RevenuePoint[]> {
  const now = new Date()
  const window = getRangeWindow(range, now)

  const dateFilter = window.currentStart
    ? Prisma.sql`AND COALESCE(paid_at, created_at) >= ${window.currentStart} AND COALESCE(paid_at, created_at) < ${window.currentEnd}`
    : Prisma.empty

  const rows = await prisma.$queryRaw<
    Array<{ day_key: string; revenue: bigint | number | null; orders: bigint | number | null }>
  >(Prisma.sql`
    SELECT
      to_char(date_trunc('day', COALESCE(paid_at, created_at) AT TIME ZONE 'Africa/Lagos'), 'YYYY-MM-DD') AS day_key,
      COALESCE(SUM(total_kobo), 0) AS revenue,
      COUNT(*) AS orders
    FROM orders
    WHERE status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled')
      ${dateFilter}
    GROUP BY 1
    ORDER BY 1 ASC
  `)

  return fillDailySeries(rows, range, now)
}

export async function getTopProducts(
  limit = 10,
  range: RevenueRange = '30d',
): Promise<TopProductStat[]> {
  const window = getRangeWindow(range)
  const dateFilter = window.currentStart
    ? Prisma.sql`AND COALESCE(o.paid_at, o.created_at) >= ${window.currentStart} AND COALESCE(o.paid_at, o.created_at) < ${window.currentEnd}`
    : Prisma.empty

  const rows = await prisma.$queryRaw<
    Array<{
      product_id: string
      name: string
      qty_sold: bigint | number | null
      revenue: bigint | number | null
      order_count: bigint | number | null
    }>
  >(Prisma.sql`
    SELECT
      p.id AS product_id,
      p.name AS name,
      COALESCE(SUM(oi.qty), 0) AS qty_sold,
      COALESCE(SUM(oi.qty * oi.unit_price_kobo), 0) AS revenue,
      COUNT(DISTINCT o.id) AS order_count
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    JOIN product_variants v ON v.id = oi.variant_id
    JOIN products p ON p.id = v.product_id
    WHERE o.status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled')
      ${dateFilter}
    GROUP BY p.id, p.name
    ORDER BY revenue DESC, qty_sold DESC
    LIMIT ${limit}
  `)

  return rows.map((r) => ({
    productId: r.product_id,
    name: r.name,
    qtySold: Number(r.qty_sold ?? 0),
    revenueKobo: Number(r.revenue ?? 0),
    orderCount: Number(r.order_count ?? 0),
  }))
}

export async function getSizeDistribution(range: RevenueRange = '30d'): Promise<SizeStat[]> {
  const window = getRangeWindow(range)
  const dateFilter = window.currentStart
    ? Prisma.sql`AND COALESCE(o.paid_at, o.created_at) >= ${window.currentStart} AND COALESCE(o.paid_at, o.created_at) < ${window.currentEnd}`
    : Prisma.empty

  const rows = await prisma.$queryRaw<
    Array<{
      size_snap: string
      qty: bigint | number | null
    }>
  >(Prisma.sql`
    SELECT
      oi.size_snap,
      COALESCE(SUM(oi.qty), 0) AS qty
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled')
      ${dateFilter}
    GROUP BY 1
    ORDER BY qty DESC
  `)

  const totalUnits = rows.reduce((sum, r) => sum + Number(r.qty ?? 0), 0)

  return rows.map((r) => {
    const qtySold = Number(r.qty ?? 0)
    return {
      size: r.size_snap,
      qtySold,
      sharePct: totalUnits > 0 ? roundOneDecimal((qtySold / totalUnits) * 100) : 0,
    }
  })
}

export async function getColorDistribution(range: RevenueRange = '30d'): Promise<ColorStat[]> {
  const window = getRangeWindow(range)
  const dateFilter = window.currentStart
    ? Prisma.sql`AND COALESCE(o.paid_at, o.created_at) >= ${window.currentStart} AND COALESCE(o.paid_at, o.created_at) < ${window.currentEnd}`
    : Prisma.empty

  const rows = await prisma.$queryRaw<
    Array<{
      color_label: string
      color_hex: string | null
      qty: bigint | number | null
      revenue: bigint | number | null
    }>
  >(Prisma.sql`
    SELECT
      COALESCE(NULLIF(TRIM(oi.color_snap), ''), 'Standard') AS color_label,
      MAX(NULLIF(TRIM(oi.color_hex_snap), '')) AS color_hex,
      COALESCE(SUM(oi.qty), 0) AS qty,
      COALESCE(SUM(oi.qty * oi.unit_price_kobo), 0) AS revenue
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled')
      ${dateFilter}
    GROUP BY 1
    ORDER BY qty DESC, revenue DESC
  `)

  const totalUnits = rows.reduce((sum, r) => sum + Number(r.qty ?? 0), 0)

  return rows.map((r) => {
    const qtySold = Number(r.qty ?? 0)
    return {
      color: r.color_label,
      colorHex: r.color_hex,
      qtySold,
      revenueKobo: Number(r.revenue ?? 0),
      sharePct: totalUnits > 0 ? roundOneDecimal((qtySold / totalUnits) * 100) : 0,
    }
  })
}

export async function getPaymentOutcomes(
  range: RevenueRange = '30d',
): Promise<PaymentOutcomeStats> {
  const now = new Date()
  const window = getRangeWindow(range, now)
  const staleCutoff = new Date(now.getTime() - STALE_PENDING_MINUTES * 60 * 1000)

  const dateFilter = window.currentStart
    ? Prisma.sql`AND COALESCE(paid_at, created_at) >= ${window.currentStart} AND COALESCE(paid_at, created_at) < ${window.currentEnd}`
    : Prisma.empty

  const rows = await prisma.$queryRaw<
    Array<{ bucket: string; count: bigint | number }>
  >(Prisma.sql`
    SELECT
      CASE
        WHEN status = 'pending' AND created_at < ${staleCutoff} THEN 'abandoned'
        ELSE status
      END AS bucket,
      COUNT(*) AS count
    FROM orders
    WHERE 1 = 1
      ${dateFilter}
    GROUP BY 1
  `)

  const counts: PaymentOutcomeStats = {
    paid: 0,
    failed: 0,
    abandoned: 0,
    pending: 0,
    refunded: 0,
    cancelled: 0,
  }

  for (const row of rows) {
    const n = Number(row.count ?? 0)
    if (REALIZED_REVENUE_SET.has(row.bucket)) {
      counts.paid += n
    } else if (row.bucket === 'failed') {
      counts.failed += n
    } else if (row.bucket === 'abandoned') {
      counts.abandoned += n
    } else if (row.bucket === 'pending') {
      counts.pending += n
    } else if (row.bucket === 'refunded') {
      counts.refunded += n
    } else if (row.bucket === 'cancelled') {
      counts.cancelled += n
    }
  }

  return counts
}

export async function getFulfillmentPipeline(): Promise<FulfillmentPipelineStats> {
  const rows = await prisma.$queryRaw<
    Array<{ status: string; count: bigint | number }>
  >(Prisma.sql`
    SELECT status, COUNT(*) AS count
    FROM orders
    WHERE status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled')
    GROUP BY status
  `)

  const pipeline: FulfillmentPipelineStats = {
    paid: 0,
    waiting_confirmation: 0,
    confirmed: 0,
    sent_out: 0,
    delivered: 0,
    needsAction: 0,
  }

  for (const row of rows) {
    const n = Number(row.count ?? 0)
    if (row.status === 'paid') pipeline.paid += n
    else if (row.status === 'waiting_confirmation') pipeline.waiting_confirmation += n
    else if (row.status === 'confirmed') pipeline.confirmed += n
    else if (row.status === 'sent_out') pipeline.sent_out += n
    else if (row.status === 'delivered' || row.status === 'fulfilled') pipeline.delivered += n
  }

  pipeline.needsAction =
    pipeline.paid + pipeline.waiting_confirmation + pipeline.confirmed

  return pipeline
}

export async function getCustomerHealth(
  range: RevenueRange = '30d',
): Promise<CustomerHealthStats> {
  const window = getRangeWindow(range)

  const [totalCustomers, newCustomersInRange, buyerRows] = await Promise.all([
    prisma.profile.count({ where: { role: 'customer' } }),
    window.currentStart
      ? prisma.profile.count({
          where: {
            role: 'customer',
            createdAt: { gte: window.currentStart, lt: window.currentEnd },
          },
        })
      : prisma.profile.count({ where: { role: 'customer' } }),
    prisma.$queryRaw<
      Array<{
        paying_customers: bigint | number | null
        repeat_customers: bigint | number | null
      }>
    >(Prisma.sql`
      SELECT
        COUNT(*) AS paying_customers,
        COUNT(*) FILTER (WHERE paid_count >= 2) AS repeat_customers
      FROM (
        SELECT o.user_id, COUNT(*) AS paid_count
        FROM orders o
        JOIN profiles p ON p.id = o.user_id
        WHERE p.role = 'customer'
          AND o.status IN ('paid', 'waiting_confirmation', 'confirmed', 'sent_out', 'delivered', 'fulfilled')
        GROUP BY o.user_id
      ) sub
    `),
  ])

  const row = buyerRows[0]
  const payingCustomers = Number(row?.paying_customers ?? 0)
  const repeatCustomers = Number(row?.repeat_customers ?? 0)

  return {
    totalCustomers,
    newCustomersInRange,
    payingCustomers,
    repeatCustomers,
    buyerConversionRate:
      totalCustomers > 0 ? roundOneDecimal((payingCustomers / totalCustomers) * 100) : 0,
    repeatCustomerRate:
      payingCustomers > 0 ? roundOneDecimal((repeatCustomers / payingCustomers) * 100) : 0,
  }
}

export async function getActiveCartStats(): Promise<ActiveCartStats> {
  const rows = await prisma.$queryRaw<
    Array<{
      active_carts: bigint | number | null
      total_units: bigint | number | null
      potential_revenue: bigint | number | null
    }>
  >(Prisma.sql`
    SELECT
      COUNT(DISTINCT ci.cart_id) AS active_carts,
      COALESCE(SUM(ci.qty), 0) AS total_units,
      COALESCE(SUM(ci.qty * p.price_kobo), 0) AS potential_revenue
    FROM cart_items ci
    JOIN product_variants v ON v.id = ci.variant_id
    JOIN products p ON p.id = v.product_id
    WHERE p.active = true
      AND ci.qty > 0
  `)

  const row = rows[0]
  return {
    activeCarts: Number(row?.active_carts ?? 0),
    totalUnits: Number(row?.total_units ?? 0),
    potentialRevenueKobo: Number(row?.potential_revenue ?? 0),
  }
}

export async function getLowStockAlerts(threshold = 5): Promise<LowStockAlert[]> {
  const variants = await prisma.productVariant.findMany({
    where: {
      stockQty: { not: null, lt: threshold },
      product: { active: true },
    },
    orderBy: [{ stockQty: 'asc' }, { size: 'asc' }],
    take: 50,
    include: {
      product: {
        select: { id: true, name: true, slug: true },
      },
    },
  })

  return variants.map((v) => ({
    variantId: v.id,
    productId: v.product.id,
    productName: v.product.name,
    productSlug: v.product.slug,
    size: v.size,
    color: v.color,
    colorHex: v.colorHex,
    sku: v.sku,
    stockQty: v.stockQty ?? 0,
  }))
}

export async function getRecentOrders(limit = 10) {
  return prisma.order.findMany({
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      user: { select: { name: true, email: true } },
    },
  })
}

export async function getAdminOverviewBundle(
  range: RevenueRange = '30d',
): Promise<AdminOverviewBundle> {
  const [
    overview,
    revenueSeries,
    paymentOutcomes,
    fulfillment,
    customerHealth,
    activeCarts,
    topProducts,
    sizes,
    colors,
  ] = await Promise.all([
    getOverviewStats(range),
    getRevenueSeries(range),
    getPaymentOutcomes(range),
    getFulfillmentPipeline(),
    getCustomerHealth(range),
    getActiveCartStats(),
    getTopProducts(10, range),
    getSizeDistribution(range),
    getColorDistribution(range),
  ])

  return {
    range,
    overview,
    revenueSeries,
    paymentOutcomes,
    fulfillment,
    customerHealth,
    activeCarts,
    topProducts,
    sizes,
    colors,
  }
}
