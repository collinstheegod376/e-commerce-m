import Link from 'next/link'
import {
  getAdminOverviewBundle,
  getLowStockAlerts,
  getRecentOrders,
} from '@/lib/admin-analytics'
import { formatLagosDate, formatNaira } from '@/lib/money'
import { AdminOverviewClient } from '@/components/admin/AdminOverviewClient'
import { StatusBadge } from '@/components/admin/StatusBadge'

export const dynamic = 'force-dynamic'

export default async function AdminOverviewPage() {
  const [initialBundle, lowStock, recentOrders] = await Promise.all([
    getAdminOverviewBundle('30d'),
    getLowStockAlerts(5),
    getRecentOrders(10),
  ])

  return (
    <div className="space-y-8">
      <AdminOverviewClient initialBundle={initialBundle} lowStock={lowStock} />

      {/* Recent 10 Orders */}
      <div className="border border-[#e2e2de] bg-white p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
              Latest Activity
            </p>
            <h2 className="mt-1 text-lg font-bold tracking-[-0.03em]">Recent 10 Orders</h2>
          </div>
          <Link
            href="/admin/orders"
            className="text-xs font-medium uppercase tracking-[0.06em] underline underline-offset-4"
          >
            All Orders →
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#e2e2de] text-[11px] uppercase text-[#6a6a6a]">
              <tr>
                <th className="pb-3 font-medium">Reference</th>
                <th className="pb-3 font-medium">Date (WAT)</th>
                <th className="pb-3 font-medium">Customer</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 font-medium text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0f0ec]">
              {recentOrders.length > 0 ? (
                recentOrders.map((order) => (
                  <tr key={order.id} className="hover:bg-[#fafaf8]">
                    <td className="py-3 font-mono font-semibold">
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="underline underline-offset-4 hover:text-[#ff5331]"
                      >
                        {order.reference}
                      </Link>
                    </td>
                    <td className="py-3 text-[#4a4a4a]">{formatLagosDate(order.createdAt)}</td>
                    <td className="py-3">
                      <div className="font-medium text-[#030304]">
                        {order.user?.name || order.customerEmail}
                      </div>
                      <div className="text-[11px] text-[#757575]">{order.customerEmail}</div>
                    </td>
                    <td className="py-3">
                      <StatusBadge status={order.status} />
                    </td>
                    <td className="py-3 text-right font-semibold text-[#030304]">
                      {formatNaira(order.totalKobo)}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#757575]">
                    No orders yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
