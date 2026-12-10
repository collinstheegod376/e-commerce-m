'use client'

import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import type { CartLineItem } from '@/lib/cart'
import { formatNairaCompact } from '@/lib/money'
import { QtyStepper } from '@/components/storefront/QtyStepper'

interface CartLineProps {
  item: CartLineItem
  index: number
  busy: boolean
  onUpdateQty: (itemId: string, nextQty: number) => void
  onChangeVariant: (itemId: string, nextVariantId: string) => void
  onRemove: (itemId: string) => void
}

export function CartLine({
  item,
  index,
  busy,
  onUpdateQty,
  onChangeVariant,
  onRemove,
}: CartLineProps) {
  const lineTotalKobo = item.unitPriceKobo * item.qty
  const hasColor = Boolean(item.color && item.color.trim())
  const colorChoices = item.availableColorVariants ?? []

  return (
    <article className="cart-row">
      <Link
        href={`/products/${item.product.slug}`}
        className="product-mark hoodie-mark block"
      >
        {item.product.image ? (
          <img
            key={item.product.image}
            src={item.product.image}
            alt={hasColor ? `${item.product.name} — ${item.color}` : item.product.name}
          />
        ) : (
          <span>{item.product.name.slice(0, 2).toUpperCase()}</span>
        )}
      </Link>

      <div className="cart-info min-w-0">
        <p>{String(index + 1).padStart(2, '0')} / Maison Kriss</p>
        <Link href={`/products/${item.product.slug}`} className="hover:underline">
          <h2 className="break-words !text-lg leading-snug sm:!text-[1.45rem]">
            {item.product.name}
          </h2>
        </Link>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span>Size {item.size}</span>
          {hasColor ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-white/30"
                  style={{ backgroundColor: item.colorHex || '#1e293b' }}
                />
                <span>{item.color}</span>
              </span>
            </>
          ) : null}
          <span aria-hidden="true">·</span>
          <span>{formatNairaCompact(item.unitPriceKobo)} each</span>
          {item.stockQty !== null && item.stockQty < 5 ? (
            <span className="!text-[#ff5331]">Only {item.stockQty} left</span>
          ) : null}
        </div>
        {colorChoices.length > 1 ? (
          <div
            className="mt-2.5 flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label={`Switch color for ${item.product.name}`}
          >
            <span className="mr-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
              Color:
            </span>
            {colorChoices.map((opt) => {
              const isCurrent = opt.variantId === item.variantId
              const isOos = opt.stockQty !== null && opt.stockQty <= 0
              return (
                <button
                  key={opt.variantId}
                  type="button"
                  disabled={busy || isCurrent || isOos}
                  onClick={() => onChangeVariant(item.id, opt.variantId)}
                  title={
                    isOos
                      ? `${opt.color} (Out of stock)`
                      : isCurrent
                        ? `${opt.color} (Selected)`
                        : `Switch to ${opt.color}`
                  }
                  className={[
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] transition-all',
                    isCurrent
                      ? 'border-[#ff660c] bg-[#ff660c]/15 text-white'
                      : isOos
                        ? 'border-white/10 bg-[#01121a]/60 text-slate-500 line-through opacity-50 cursor-not-allowed'
                        : 'border-white/15 bg-[#01121a] text-slate-200 hover:border-[#ff660c] hover:text-white active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed',
                  ].join(' ')}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/30"
                    style={{ backgroundColor: opt.colorHex || '#1e293b' }}
                  />
                  <span>{opt.color}</span>
                </button>
              )
            })}
          </div>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={() => onRemove(item.id)}
          aria-busy={busy}
          className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 text-[11px] uppercase tracking-[0.06em] text-[#757575] underline underline-offset-4 hover:text-[#ff5331] active:opacity-70 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {busy ? <Loader2 className="h-3 w-3 animate-spin text-[#ff5331]" aria-hidden="true" /> : null}
          <span>{busy ? 'Updating…' : 'Remove'}</span>
        </button>
      </div>

      <div className="col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1 sm:contents">
        <QtyStepper
          value={item.qty}
          min={0}
          max={item.stockQty}
          disabled={busy}
          itemLabel={
            hasColor
              ? `${item.product.name} (${item.size}, ${item.color})`
              : `${item.product.name} (${item.size})`
          }
          onChange={(next) => onUpdateQty(item.id, next)}
        />

        <strong className="whitespace-nowrap font-sans text-base font-bold text-[#ff660c] sm:text-right sm:text-[0.95rem]">
          {formatNairaCompact(lineTotalKobo)}
        </strong>
      </div>
    </article>
  )
}
