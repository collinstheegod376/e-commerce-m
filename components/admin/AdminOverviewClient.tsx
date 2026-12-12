'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { formatNaira } from '@/lib/money'
import { OverviewCharts } from '@/components/admin/OverviewCharts'
import type {
  AdminOverviewBundle,
  LowStockAlert,
  RevenueRange,
} from '@/lib/admin-analytics'

interface AdminOverviewClientProps {
  initialBundle: AdminOverviewBundle
  lowStock: LowStockAlert[]
}

const RANGES: Array<{ value: RevenueRange; label: string }> = [
  { value: '7d', label: '7D' },
  { value: '30d', label: '30D' },
  { value: '90d', label: '90D' },
  { value: 'all', label: 'All Time' },
]

function DeltaBadge({
  value,
  suffix = '%',
  range,
}: {
  value: number | null
  suffix?: '%' | ' pts'
  range: RevenueRange
}) {
  if (value === null || range === 'all') return null
  const positive = value > 0
  const neutral = value === 0
  const tone = neutral
    ? 'bg-[#f4f4f1] text-[#6a6a6a]'
    : positive
      ? 'bg-emerald-50 text-emerald-700'
      : 'bg-red-50 text-red-700'

  const sign = positive ? '+' : ''
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold ${tone}`}>
      {sign}
      {value.toFixed(1)}
      {suffix} vs prev {range}
    </span>
  )
}

export function AdminOverviewClient({
  initialBundle,
  lowStock,
}: AdminOverviewClientProps) {
  const [bundle, setBundle] = useState<AdminOverviewBundle>(initialBundle)
  const [range, setRange] = useState<RevenueRange>(initialBundle.range)
  const [loading, setLoading] = useState(false)
  const [productSort, setProductSort] = useState<'revenue' | 'units'>('revenue')
  const [demandTab, setDemandTab] = useState<'sizes' | 'colors'>('sizes')
  const requestSeqRef = useRef(0)
  const abortControllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
    }
  }, [])

  async function handleRangeChange(nextRange: RevenueRange) {
    if (nextRange === range && !loading) return
    setRange(nextRange)
    abortControllerRef.current?.abort()
    const controller = new AbortController()
    abortControllerRef.current = controller
    const seq = ++requestSeqRef.current
    setLoading(true)

    try {
      const res = await fetch(`/api/admin/stats/overview?range=${nextRange}&bundle=1`, {
        signal: controller.signal,
      })
      if (res.ok && seq === requestSeqRef.current) {
        const nextBundle = (await res.json()) as AdminOverviewBundle
        if (seq === requestSeqRef.current) {
          setBundle(nextBundle)
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false)
      }
    }
  }

  const sortedTopProducts = useMemo(() => {
    const items = [...bundle.topProducts]
    if (productSort === 'units') {
      items.sort((a, b) => b.qtySold - a.qtySold || b.revenueKobo - a.revenueKobo)
    } else {
      items.sort((a, b) => b.revenueKobo - a.revenueKobo || b.qtySold - a.qtySold)
    }
    return items
  }, [bundle.topProducts, productSort])

  const { overview, fulfillment, customerHealth, activeCarts } = bundle
  const rangeBadge = range === 'all' ? 'All Time' : `Last ${range.toUpperCase()}`

  const fulfillmentStages = [
    { key: 'paid', label: 'Paid', count: fulfillment.paid, highlight: fulfillment.paid > 0 },
    {
      key: 'waiting_confirmation',
      label: 'Waiting Confirmation',
      count: fulfillment.waiting_confirmation,
      highlight: fulfillment.waiting_confirmation > 0,
    },
    {
      key: 'confirmed',
      label: 'Confirmed',
      count: fulfillment.confirmed,
      highlight: fulfillment.confirmed > 0,
    },
    { key: 'sent_out', label: 'Sent Out', count: fulfillment.sent_out, highlight: false },
    { key: 'delivered', label: 'Delivered', count: fulfillment.delivered, highlight: false },
  ]

  return (
    <div className="space-y-8">
      {/* Header + Global Date Filter */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
            Analytics &amp; Store Health · Africa/Lagos (WAT)
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-[-0.04em]">Overview</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex border border-[#d6d6d6] bg-[#f7f7f5]"
            role="group"
            aria-label="Analytics date range"
          >
            {RANGES.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleRangeChange(opt.value)}
                className={`px-3 py-2 text-xs font-medium transition-colors ${
                  range === opt.value
                    ? 'bg-[#030304] text-white'
                    : 'text-[#4a4a4a] hover:text-[#030304]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <Link
            href="/admin/products/new"
            className="bg-[#030304] px-4 py-2 text-xs font-medium uppercase tracking-[0.06em] text-white hover:bg-[#1f1f22]"
          >
            + New Product
          </Link>
        </div>
      </div>

      {/* Primary KPI Cards */}
      <div
        className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5 transition-opacity ${
          loading ? 'opacity-60' : ''
        }`}
      >
        {/* Net Revenue */}
        <div className="border border-[#e2e2de] bg-white p-5 flex flex-col justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Net Revenue ({rangeBadge})
            </p>
            <p className="mt-2 text-2xl font-bold tracking-[-0.03em] text-[#030304]">
              {formatNaira(overview.revenue)}
            </p>
          </div>
          <div className="space-y-1">
            <DeltaBadge value={overview.deltas.revenuePct} range={range} />
            <p className="text-[11px] text-[#6a6a6a]">
              Merch {formatNaira(overview.merchandiseRevenue)}
              {overview.shippingRevenue > 0
                ? ` · Ship ${formatNaira(overview.shippingRevenue)}`
                : ''}
            </p>
            {overview.refundedRevenue > 0 && (
              <p className="text-[11px] text-indigo-700">
                Refunded: {formatNaira(overview.refundedRevenue)} ({overview.refundedOrders})
              </p>
            )}
          </div>
        </div>

        {/* Paid Orders */}
        <div className="border border-[#e2e2de] bg-white p-5 flex flex-col justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Paid Orders ({rangeBadge})
            </p>
            <p className="mt-2 text-2xl font-bold tracking-[-0.03em] text-[#030304]">
              {overview.orders.toLocaleString('en-NG')}
            </p>
          </div>
          <div className="space-y-1">
            <DeltaBadge value={overview.deltas.ordersPct} range={range} />
            {(overview.refundedOrders > 0 || overview.cancelledOrders > 0) && (
              <p className="text-[11px] text-[#6a6a6a]">
                {overview.refundedOrders > 0 ? `${overview.refundedOrders} refunded` : ''}
                {overview.refundedOrders > 0 && overview.cancelledOrders > 0 ? ' · ' : ''}
                {overview.cancelledOrders > 0 ? `${overview.cancelledOrders} cancelled` : ''}
              </p>
            )}
          </div>
        </div>

        {/* Customers (excluding admins) */}
        <div className="border border-[#e2e2de] bg-white p-5 flex flex-col justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Customers
            </p>
            <p className="mt-2 text-2xl font-bold tracking-[-0.03em] text-[#030304]">
              {overview.users.toLocaleString('en-NG')}
            </p>
          </div>
          <div className="space-y-1">
            <DeltaBadge value={overview.deltas.newUsersPct} range={range} />
            <p className="text-[11px] text-[#6a6a6a]">
              +{overview.newUsers.toLocaleString('en-NG')} new ({rangeBadge.toLowerCase()})
            </p>
          </div>
        </div>

        {/* Average Order Value */}
        <div className="border border-[#e2e2de] bg-white p-5 flex flex-col justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Average Order Value
            </p>
            <p className="mt-2 text-2xl font-bold tracking-[-0.03em] text-[#030304]">
              {formatNaira(overview.aov)}
            </p>
          </div>
          <div>
            <DeltaBadge value={overview.deltas.aovPct} range={range} />
          </div>
        </div>

        {/* Payment Success Rate */}
        <div className="border border-[#e2e2de] bg-white p-5 flex flex-col justify-between gap-2">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Payment Success Rate
            </p>
            <p className="mt-2 text-2xl font-bold tracking-[-0.03em] text-[#030304]">
              {overview.successRate.toFixed(1)}%
            </p>
          </div>
          <div className="space-y-1">
            <DeltaBadge value={overview.deltas.successRatePts} suffix=" pts" range={range} />
            <p className="text-[11px] text-[#6a6a6a]">Pending &gt;30m counted abandoned</p>
          </div>
        </div>
      </div>

      {/* Fulfillment Pipeline Strip (Live Ops) */}
      <div className="border border-[#e2e2de] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Live Order Operations
            </p>
            <h2 className="mt-0.5 text-base font-bold tracking-[-0.03em]">
              Fulfillment Pipeline
            </h2>
          </div>
          <span
            className={`px-2.5 py-1 text-xs font-semibold ${
              fulfillment.needsAction > 0
                ? 'bg-[#fff1ee] text-[#ff5331] border border-[#ff5331]/30'
                : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {fulfillment.needsAction > 0
              ? `${fulfillment.needsAction} awaiting dispatch`
              : 'All caught up'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {fulfillmentStages.map((stage) => (
            <Link
              key={stage.key}
              href={`/admin/orders?status=${stage.key}`}
              className="group border border-[#ecece8] bg-[#fafaf8] p-3.5 transition-colors hover:border-[#030304]"
            >
              <p className="text-[10px] uppercase tracking-[0.06em] text-[#6a6a6a] group-hover:text-[#030304]">
                {stage.label}
              </p>
              <p
                className={`mt-1.5 text-xl font-bold tracking-[-0.03em] ${
                  stage.highlight ? 'text-[#ff5331]' : 'text-[#030304]'
                }`}
              >
                {stage.count.toLocaleString('en-NG')}
              </p>
            </Link>
          ))}
        </div>
      </div>

      {/* Customer Health + Live Active Carts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-[#e2e2de] bg-white p-5 lg:col-span-7">
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
            Retention &amp; Conversion
          </p>
          <h2 className="mt-0.5 mb-4 text-base font-bold tracking-[-0.03em]">
            Member &amp; Repeat-Buyer Health
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="border-l-2 border-[#030304] pl-3">
              <p className="text-[11px] uppercase tracking-[0.06em] text-[#6a6a6a]">
                Buyer Conversion
              </p>
              <p className="mt-1 text-xl font-bold text-[#030304]">
                {customerHealth.buyerConversionRate.toFixed(1)}%
              </p>
              <p className="text-[11px] text-[#6a6a6a]">
                {customerHealth.payingCustomers} of {customerHealth.totalCustomers} customers
              </p>
            </div>
            <div className="border-l-2 border-[#ff5331] pl-3">
              <p className="text-[11px] uppercase tracking-[0.06em] text-[#6a6a6a]">
                Repeat Buyer Rate
              </p>
              <p className="mt-1 text-xl font-bold text-[#030304]">
                {customerHealth.repeatCustomerRate.toFixed(1)}%
              </p>
              <p className="text-[11px] text-[#6a6a6a]">
                {customerHealth.repeatCustomers} with 2+ paid orders
              </p>
            </div>
            <div className="border-l-2 border-[#a3a3a3] pl-3">
              <p className="text-[11px] uppercase tracking-[0.06em] text-[#6a6a6a]">
                New Signups ({rangeBadge})
              </p>
              <p className="mt-1 text-xl font-bold text-[#030304]">
                {customerHealth.newCustomersInRange.toLocaleString('en-NG')}
              </p>
              <p className="text-[11px] text-[#6a6a6a]">Customer accounts only</p>
            </div>
          </div>
        </div>

        <div className="border border-[#e2e2de] bg-white p-5 lg:col-span-5">
          <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
            Live Demand Signal
          </p>
          <h2 className="mt-0.5 mb-4 text-base font-bold tracking-[-0.03em]">
            Active Shopping Bags
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.06em] text-[#6a6a6a]">
                Active Carts
              </p>
              <p className="mt-1 text-xl font-bold text-[#030304]">
                {activeCarts.activeCarts.toLocaleString('en-NG')}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.06em] text-[#6a6a6a]">
                Units in Bags
              </p>
              <p className="mt-1 text-xl font-bold text-[#030304]">
                {activeCarts.totalUnits.toLocaleString('en-NG')}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.06em] text-[#6a6a6a]">
                Bag Value
              </p>
              <p className="mt-1 text-xl font-bold text-[#030304]">
                {formatNaira(activeCarts.potentialRevenueKobo)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Charts */}
      <OverviewCharts
        range={range}
        series={bundle.revenueSeries}
        paymentOutcomes={bundle.paymentOutcomes}
        loading={loading}
      />

      {/* Top Products + Fit & Color Breakdown + Low Stock Alerts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Top Products with Revenue / Units Toggle */}
        <div className="border border-[#e2e2de] bg-white p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
                Best Performers ({rangeBadge})
              </p>
              <h2 className="mt-1 text-lg font-bold tracking-[-0.03em]">Top Products</h2>
            </div>
            <div className="inline-flex border border-[#d6d6d6] bg-[#f7f7f5] text-[11px]">
              <button
                type="button"
                onClick={() => setProductSort('revenue')}
                className={`px-2.5 py-1 font-medium ${
                  productSort === 'revenue'
                    ? 'bg-[#030304] text-white'
                    : 'text-[#4a4a4a] hover:text-[#030304]'
                }`}
              >
                Revenue
              </button>
              <button
                type="button"
                onClick={() => setProductSort('units')}
                className={`px-2.5 py-1 font-medium ${
                  productSort === 'units'
                    ? 'bg-[#030304] text-white'
                    : 'text-[#4a4a4a] hover:text-[#030304]'
                }`}
              >
                Units
              </button>
            </div>
          </div>

          {sortedTopProducts.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e2e2de] text-[11px] uppercase text-[#6a6a6a]">
                  <tr>
                    <th className="pb-2 font-medium">Product</th>
                    <th className="pb-2 font-medium text-right">Qty</th>
                    <th className="pb-2 font-medium text-right">Merch Rev</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f0ec]">
                  {sortedTopProducts.map((p) => (
                    <tr key={p.productId}>
                      <td className="py-2.5 font-medium text-[#030304]">
                        <Link
                          href={`/admin/products/${p.productId}`}
                          className="hover:underline"
                        >
                          {p.name}
                        </Link>
                      </td>
                      <td className="py-2.5 text-right text-[#4a4a4a]">{p.qtySold}</td>
                      <td className="py-2.5 text-right font-semibold text-[#030304]">
                        {formatNaira(p.revenueKobo)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#757575]">No paid product sales in this range yet.</p>
          )}
        </div>

        {/* Size & Color Breakdown */}
        <div className="border border-[#e2e2de] bg-white p-6 lg:col-span-3">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
                Demand Mix
              </p>
              <h2 className="mt-1 text-lg font-bold tracking-[-0.03em]">
                {demandTab === 'sizes' ? 'Sizes' : 'Colors'}
              </h2>
            </div>
            <div className="inline-flex border border-[#d6d6d6] bg-[#f7f7f5] text-[11px]">
              <button
                type="button"
                onClick={() => setDemandTab('sizes')}
                className={`px-2 py-1 font-medium ${
                  demandTab === 'sizes'
                    ? 'bg-[#030304] text-white'
                    : 'text-[#4a4a4a] hover:text-[#030304]'
                }`}
              >
                Size
              </button>
              <button
                type="button"
                onClick={() => setDemandTab('colors')}
                className={`px-2 py-1 font-medium ${
                  demandTab === 'colors'
                    ? 'bg-[#030304] text-white'
                    : 'text-[#4a4a4a] hover:text-[#030304]'
                }`}
              >
                Color
              </button>
            </div>
          </div>

          {demandTab === 'sizes' ? (
            bundle.sizes.length > 0 ? (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e2e2de] text-[11px] uppercase text-[#6a6a6a]">
                  <tr>
                    <th className="pb-2 font-medium">Size</th>
                    <th className="pb-2 font-medium text-right">Units</th>
                    <th className="pb-2 font-medium text-right">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f0f0ec]">
                  {bundle.sizes.map((s) => (
                    <tr key={s.size}>
                      <td className="py-2.5 font-semibold text-[#030304]">{s.size}</td>
                      <td className="py-2.5 text-right text-[#4a4a4a]">{s.qtySold}</td>
                      <td className="py-2.5 text-right text-[#6a6a6a]">
                        {s.sharePct.toFixed(0)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-xs text-[#757575]">No paid size data in this range.</p>
            )
          ) : bundle.colors.length > 0 ? (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#e2e2de] text-[11px] uppercase text-[#6a6a6a]">
                <tr>
                  <th className="pb-2 font-medium">Color</th>
                  <th className="pb-2 font-medium text-right">Units</th>
                  <th className="pb-2 font-medium text-right">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f0ec]">
                {bundle.colors.map((c) => (
                  <tr key={c.color}>
                    <td className="py-2.5 font-semibold text-[#030304]">
                      <span className="inline-flex items-center gap-1.5">
                        {c.colorHex && (
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: c.colorHex }}
                          />
                        )}
                        {c.color}
                      </span>
                    </td>
                    <td className="py-2.5 text-right text-[#4a4a4a]">{c.qtySold}</td>
                    <td className="py-2.5 text-right text-[#6a6a6a]">
                      {c.sharePct.toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-[#757575]">No paid color data in this range.</p>
          )}
        </div>

        {/* Variant-Accurate Low Stock Alerts */}
        <div className="border border-[#e2e2de] bg-white p-6 lg:col-span-4">
          <div className="flex items-center justify-between mb-4">
            <div>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#ff5331]">
                Inventory Watch (Stock &lt; 5)
              </p>
              <h2 className="mt-1 text-lg font-bold tracking-[-0.03em]">
                Low Stock Alerts
              </h2>
            </div>
            <span className="border border-[#ff5331] px-2 py-0.5 text-xs font-semibold text-[#ff5331]">
              {lowStock.length}
            </span>
          </div>

          {lowStock.length > 0 ? (
            <ul className="divide-y divide-[#f0f0ec] text-xs max-h-[340px] overflow-y-auto pr-1">
              {lowStock.map((alert) => (
                <li
                  key={alert.variantId}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <Link
                      href={`/admin/products/${alert.productId}`}
                      className="font-semibold text-[#030304] hover:underline"
                    >
                      {alert.productName}
                    </Link>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#6a6a6a]">
                      <span>Size {alert.size}</span>
                      {alert.color && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            {alert.colorHex && (
                              <span
                                className="inline-block h-2 w-2 rounded-full border border-black/15"
                                style={{ backgroundColor: alert.colorHex }}
                              />
                            )}
                            {alert.color}
                          </span>
                        </>
                      )}
                      {alert.sku ? <span>· {alert.sku}</span> : null}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 font-semibold ${
                      alert.stockQty === 0
                        ? 'bg-red-50 text-red-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {alert.stockQty === 0 ? 'Out of stock' : `${alert.stockQty} left`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-[#757575]">
              All tracked variants have 5+ units in stock.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
