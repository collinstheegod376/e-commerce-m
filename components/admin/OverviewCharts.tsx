'use client'

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatNaira, formatNairaCompact } from '@/lib/money'
import type {
  PaymentOutcomeStats,
  RevenuePoint,
  RevenueRange,
} from '@/lib/admin-analytics'

interface OverviewChartsProps {
  range: RevenueRange
  series: RevenuePoint[]
  paymentOutcomes: PaymentOutcomeStats
  loading?: boolean
}

export function OverviewCharts({
  range,
  series,
  paymentOutcomes,
  loading = false,
}: OverviewChartsProps) {
  const chartData = series.map((pt) => ({
    date: pt.date,
    label: pt.date.slice(5), // MM-DD for cleaner axis ticks
    revenueNaira: Math.round(pt.revenueKobo / 100),
    revenueKobo: pt.revenueKobo,
    orders: pt.orders,
  }))

  const hasAnySales = chartData.some((pt) => pt.revenueKobo > 0 || pt.orders > 0)

  const donutData = [
    { name: 'Paid', value: paymentOutcomes.paid, color: '#030304' },
    { name: 'Failed', value: paymentOutcomes.failed, color: '#ff5331' },
    { name: 'Abandoned', value: paymentOutcomes.abandoned, color: '#a3a3a3' },
    { name: 'Live Pending', value: paymentOutcomes.pending, color: '#d4a017' },
    { name: 'Refunded', value: paymentOutcomes.refunded, color: '#6366f1' },
    { name: 'Cancelled', value: paymentOutcomes.cancelled, color: '#64748b' },
  ].filter((d) => d.value > 0)

  const rangeLabel = range === 'all' ? 'All Time' : `Last ${range.toUpperCase()}`

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Revenue Line Chart */}
      <div className="border border-[#e2e2de] bg-white p-6 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Net Realized Revenue · Daily (WAT)
            </p>
            <h2 className="mt-1 text-lg font-bold tracking-[-0.03em]">
              Revenue Trend (₦)
            </h2>
          </div>
          <span className="text-xs text-[#6a6a6a]">
            {rangeLabel} ·{' '}
            <strong className="text-[#030304]">
              {formatNairaCompact(series.reduce((sum, pt) => sum + pt.revenueKobo, 0))}
            </strong>
          </span>
        </div>

        <div className={`h-[260px] w-full transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {hasAnySales ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid stroke="#ecece8" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6a6a6a' }} minTickGap={16} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#6a6a6a' }}
                  tickFormatter={(val: number) => `₦${val.toLocaleString('en-NG')}`}
                  width={84}
                />
                <Tooltip
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.date ? `${payload[0].payload.date} (WAT)` : ''
                  }
                  formatter={(value: number) => [formatNaira(value * 100), 'Revenue']}
                  contentStyle={{
                    backgroundColor: '#030304',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="revenueNaira"
                  stroke="#030304"
                  strokeWidth={2.25}
                  dot={chartData.length <= 31 ? { r: 2.5, fill: '#ff5331' } : false}
                  activeDot={{ r: 5, fill: '#ff5331' }}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center border border-dashed border-[#d6d6d6] text-xs text-[#757575]">
              No paid revenue recorded in this time range yet.
            </div>
          )}
        </div>
      </div>

      {/* Payment Outcomes Donut */}
      <div className="border border-[#e2e2de] bg-white p-6 lg:col-span-4 flex flex-col">
        <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
          Checkout Funnel ({rangeLabel})
        </p>
        <h2 className="mt-1 text-lg font-bold tracking-[-0.03em]">Payment Outcomes</h2>

        <div className={`h-[190px] w-full mt-3 transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {donutData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={50}
                  outerRadius={76}
                  paddingAngle={2}
                >
                  {donutData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center border border-dashed border-[#d6d6d6] text-xs text-[#757575]">
              No orders recorded in this range.
            </div>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-[#ecece8] pt-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[#030304]">Paid</span>
            <strong>{paymentOutcomes.paid}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#ff5331]">Failed</span>
            <strong>{paymentOutcomes.failed}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#757575]">Abandoned</span>
            <strong>{paymentOutcomes.abandoned}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-amber-700">Live Pending</span>
            <strong>{paymentOutcomes.pending}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-indigo-700">Refunded</span>
            <strong>{paymentOutcomes.refunded}</strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-600">Cancelled</span>
            <strong>{paymentOutcomes.cancelled}</strong>
          </div>
        </div>
      </div>

      {/* Orders Bar Chart */}
      <div className="border border-[#e2e2de] bg-white p-6 lg:col-span-12">
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Order Volume ({rangeLabel} · WAT)
            </p>
            <h2 className="mt-1 text-lg font-bold tracking-[-0.03em]">
              Paid Orders Per Day
            </h2>
          </div>
          <span className="text-xs text-[#6a6a6a]">
            Total orders:{' '}
            <strong className="text-[#030304]">
              {series.reduce((sum, pt) => sum + pt.orders, 0).toLocaleString('en-NG')}
            </strong>
          </span>
        </div>

        <div className={`h-[200px] w-full transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {hasAnySales ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid stroke="#ecece8" strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6a6a6a' }} minTickGap={16} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6a6a6a' }} />
                <Tooltip
                  labelFormatter={(_, payload) =>
                    payload?.[0]?.payload?.date ? `${payload[0].payload.date} (WAT)` : ''
                  }
                  contentStyle={{
                    backgroundColor: '#030304',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="orders" fill="#030304" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="flex h-full items-center justify-center border border-dashed border-[#d6d6d6] text-xs text-[#757575]">
              No paid orders in this range yet.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
