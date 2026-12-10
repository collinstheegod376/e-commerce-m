'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { formatNairaCompact } from '@/lib/money'
import { getProductEditorialMeta } from '@/lib/models-3d'
import { parseProductColors, resolveImagesForColor } from '@/lib/product-colors'
import {
  SizeSelector,
  deriveAvailableColors,
  getVariantsForColor,
  pickInitialColor,
  pickVariantForColor,
  type StorefrontVariant,
} from '@/components/storefront/SizeSelector'
import { AddToCart } from '@/components/storefront/AddToCart'

export interface StorefrontProduct {
  id: string
  slug: string
  name: string
  description: string | null
  priceKobo: number
  images: string[]
  colors?: unknown
  variants: StorefrontVariant[]
}

interface ProductCardProps {
  product: StorefrontProduct
  index: number
}

export function ProductCard({ product, index }: ProductCardProps) {
  const parsedColors = useMemo(() => parseProductColors(product.colors), [product.colors])
  const availableColors = useMemo(
    () => deriveAvailableColors(product.colors, product.variants),
    [product.colors, product.variants],
  )

  const [selectedColor, setSelectedColor] = useState<string | null>(() =>
    pickInitialColor(availableColors, product.variants),
  )
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(() => {
    const initialColor = pickInitialColor(availableColors, product.variants)
    return pickVariantForColor(product.variants, initialColor)?.id ?? null
  })

  const colorVariants = useMemo(
    () => getVariantsForColor(product.variants, selectedColor),
    [product.variants, selectedColor],
  )
  const selectedVariant = colorVariants.find((v) => v.id === selectedVariantId) ?? null
  const outOfStock =
    !selectedVariant || (selectedVariant.stockQty !== null && selectedVariant.stockQty <= 0)
  const meta = getProductEditorialMeta(product.slug, index)
  const resolvedImages = resolveImagesForColor(product.images, parsedColors, selectedColor)
  const heroImg = resolvedImages[0] ?? product.images[0] ?? null

  function handleSelectColor(nextColor: string) {
    setSelectedColor(nextColor)
    const nextVariant = pickVariantForColor(
      product.variants,
      nextColor,
      selectedVariant?.size ?? null,
    )
    setSelectedVariantId(nextVariant?.id ?? null)
  }

  return (
    <article className="group flex flex-col rounded-2xl border border-white/12 bg-[#041b26]/90 p-6 shadow-lg transition-all duration-300 hover:-translate-y-1 hover:border-[#ff660c]/60 hover:bg-[#072330] hover:shadow-[0_16px_40px_rgba(0,0,0,0.45)]">
      <div className="flex items-center justify-between text-xs">
        <span className="rounded-full border border-[#ff660c]/35 bg-[#ff660c]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#ff660c]">
          Pre-Order
        </span>
        <span className="font-brush text-base text-slate-400 group-hover:text-[#ff660c]">
          {String(index + 1).padStart(2, '0')}
        </span>
      </div>

      <Link
        href={`/products/${product.slug}`}
        className="product-mark hoodie-mark my-4 block overflow-hidden"
      >
        {heroImg ? (
          <Image
            key={heroImg}
            src={heroImg}
            alt={selectedColor ? `${product.name} — ${selectedColor}` : product.name}
            width={600}
            height={600}
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          />
        ) : (
          <span>{product.name.slice(0, 2).toUpperCase()}</span>
        )}
      </Link>

      <div className="mb-5 flex-1">
        <span className="result-meta">{meta.eyebrow}</span>
        <Link
          href={`/products/${product.slug}`}
          className="mt-1.5 block transition-colors group-hover:text-[#ff660c]"
        >
          <h3 className="font-brush text-2xl uppercase tracking-[0.02em] text-[#f8fafc] transition-colors group-hover:text-[#ff660c]">
            {product.name}
          </h3>
        </Link>
        <p className="mt-2 text-base font-extrabold text-[#ff660c]">
          {formatNairaCompact(product.priceKobo)}
        </p>
      </div>

      <div className="space-y-3.5 border-t border-white/10 pt-4">
        {availableColors.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={`Color for ${product.name}`}>
              {availableColors.map((colorOpt) => {
                const isSelected =
                  selectedColor?.toLowerCase() === colorOpt.name.toLowerCase()
                const variantsForOpt = getVariantsForColor(product.variants, colorOpt.name)
                const colorAllOos =
                  variantsForOpt.length > 0 &&
                  variantsForOpt.every((v) => v.stockQty !== null && v.stockQty <= 0)
                return (
                  <button
                    key={colorOpt.name}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={`${colorOpt.name}${colorAllOos ? ' (Out of stock)' : ''}`}
                    title={colorAllOos ? `${colorOpt.name} (Out of stock)` : colorOpt.name}
                    onClick={() => handleSelectColor(colorOpt.name)}
                    className={[
                      'relative h-5 w-5 rounded-full border border-white/30 transition-all duration-200 active:scale-95',
                      isSelected
                        ? 'ring-2 ring-[#ff660c] ring-offset-2 ring-offset-[#041b26] scale-105'
                        : 'opacity-80 hover:opacity-100 hover:scale-105',
                      colorAllOos ? 'opacity-45' : '',
                    ].join(' ')}
                    style={{ backgroundColor: colorOpt.hex }}
                  />
                )
              })}
            </div>
            {selectedColor ? (
              <span className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-300">
                {selectedColor}
              </span>
            ) : null}
          </div>
        ) : null}

        <SizeSelector
          variants={colorVariants}
          selectedId={selectedVariantId}
          onSelect={setSelectedVariantId}
          compact
        />
        <AddToCart
          variantId={selectedVariantId}
          qty={1}
          disabled={outOfStock}
          label={outOfStock ? 'Out of stock' : 'Pre-Order Now'}
        />
      </div>
    </article>
  )
}
