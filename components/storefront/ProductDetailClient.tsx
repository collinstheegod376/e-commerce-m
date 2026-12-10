'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {
  ChevronLeft,
  ChevronRight,
  Expand,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { formatNairaCompact } from '@/lib/money'
import { getProductEditorialMeta } from '@/lib/models-3d'
import { parseProductColors, resolveImagesForColor } from '@/lib/product-colors'
import {
  SizeSelector,
  deriveAvailableColors,
  getVariantsForColor,
  pickInitialColor,
  pickVariantForColor,
} from '@/components/storefront/SizeSelector'
import { QtyStepper } from '@/components/storefront/QtyStepper'
import { AddToCart } from '@/components/storefront/AddToCart'
import type { StorefrontProduct } from '@/components/storefront/ProductCard'

interface ProductDetailClientProps {
  product: StorefrontProduct
}

export function ProductDetailClient({ product }: ProductDetailClientProps) {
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
  const [qty, setQty] = useState(1)
  const [activeImageIdx, setActiveImageIdx] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const [lightboxZoomed, setLightboxZoomed] = useState(false)

  const colorVariants = useMemo(
    () => getVariantsForColor(product.variants, selectedColor),
    [product.variants, selectedColor],
  )
  const resolvedImages = useMemo(
    () => resolveImagesForColor(product.images, parsedColors, selectedColor),
    [product.images, parsedColors, selectedColor],
  )
  const images =
    resolvedImages.length > 0 ? resolvedImages : ['/assets/57c8a.png']

  const selectedVariant = colorVariants.find((v) => v.id === selectedVariantId) ?? null
  const outOfStock =
    !selectedVariant || (selectedVariant.stockQty !== null && selectedVariant.stockQty <= 0)
  const meta = getProductEditorialMeta(product.slug)
  const maxQty = selectedVariant?.stockQty ?? null

  function handleSelectColor(nextColor: string) {
    setSelectedColor(nextColor)
    const nextVariant = pickVariantForColor(
      product.variants,
      nextColor,
      selectedVariant?.size ?? null,
    )
    setSelectedVariantId(nextVariant?.id ?? null)
    setActiveImageIdx(0)
    setLightboxZoomed(false)
    setQty(1)
  }

  const safeImageIdx = Math.min(activeImageIdx, images.length - 1)
  const currentImage = images[safeImageIdx]
  const currentLabel =
    safeImageIdx === 0 ? 'Main View' : `Inspect ${safeImageIdx}`

  const handlePrevImage = useCallback(() => {
    setLightboxZoomed(false)
    setActiveImageIdx((prev) => (prev - 1 + images.length) % images.length)
  }, [images.length])

  const handleNextImage = useCallback(() => {
    setLightboxZoomed(false)
    setActiveImageIdx((prev) => (prev + 1) % images.length)
  }, [images.length])

  useEffect(() => {
    if (!lightboxOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setLightboxOpen(false)
        setLightboxZoomed(false)
      } else if (e.key === 'ArrowLeft') {
        handlePrevImage()
      } else if (e.key === 'ArrowRight') {
        handleNextImage()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [lightboxOpen, handlePrevImage, handleNextImage])

  function openLightbox(index?: number) {
    if (typeof index === 'number') {
      setActiveImageIdx(index)
    }
    setLightboxZoomed(false)
    setLightboxOpen(true)
  }

  return (
    <>
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Media / Inspect Piece Gallery */}
        <div className="min-w-0 lg:col-span-7">
          <div className="relative flex min-h-[340px] items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-b from-[#072330] to-[#041b26] p-3 shadow-2xl sm:min-h-[460px] sm:p-6">
            <div className="group relative flex h-[320px] w-full items-center justify-center overflow-hidden rounded-xl bg-slate-100 p-4 sm:h-[480px] sm:p-6">
              {/* Main / Active Angle Image */}
              <button
                type="button"
                onClick={() => openLightbox()}
                aria-label={`Inspect ${product.name} (${currentLabel}) in full screen`}
                className="flex h-full w-full cursor-zoom-in items-center justify-center"
              >
                <Image
                  src={currentImage}
                  alt={`${product.name} — ${currentLabel}`}
                  width={900}
                  height={900}
                  priority
                  sizes="(max-width: 1024px) 95vw, 56vw"
                  className="max-h-full w-full object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </button>

              {/* Top-Left Angle Pill */}
              <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full border border-white/15 bg-[#01121a]/85 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-slate-100 backdrop-blur-sm sm:left-3 sm:top-3 sm:gap-2 sm:px-3 sm:text-[10px] sm:tracking-[0.14em]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#ff660c]" />
                <span>{currentLabel}</span>
                <span className="text-slate-400">
                  {safeImageIdx + 1} / {images.length}
                </span>
              </div>

              {/* Top-Right Inspect Piece / Fullscreen Trigger */}
              <button
                type="button"
                onClick={() => openLightbox()}
                className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full border border-[#ff660c]/60 bg-[#01121a]/90 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-[#f8fafc] backdrop-blur-sm transition-all hover:border-[#ff660c] hover:bg-[#ff660c] hover:text-[#01121a] sm:right-3 sm:top-3 sm:gap-1.5 sm:px-3.5 sm:py-1.5 sm:text-[10px] sm:tracking-[0.14em]"
              >
                <Expand className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                Inspect Piece
              </button>

              {/* Prev / Next Arrows */}
              {images.length > 1 ? (
                <>
                  <button
                    type="button"
                    onClick={handlePrevImage}
                    aria-label="Previous angle"
                    className="absolute left-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[#01121a]/80 text-white backdrop-blur-sm transition-all hover:border-[#ff660c] hover:bg-[#ff660c] hover:text-[#01121a] sm:left-3 sm:h-10 sm:w-10"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextImage}
                    aria-label="Next angle"
                    className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-[#01121a]/80 text-white backdrop-blur-sm transition-all hover:border-[#ff660c] hover:bg-[#ff660c] hover:text-[#01121a] sm:right-3 sm:h-10 sm:w-10"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              ) : null}
            </div>
          </div>

          {/* Interactive Multi-Angle Thumbnail Strip */}
          <div className="mt-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              <span>
                Inspection Angles ({images.length})
              </span>
              {images.length > 1 ? (
                <button
                  type="button"
                  onClick={() => openLightbox()}
                  className="text-[#ff660c] transition-colors hover:text-[#ff853d]"
                >
                  Open Full Gallery →
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {images.map((imgUrl, idx) => {
                const isActive = safeImageIdx === idx
                const thumbLabel = idx === 0 ? 'Main' : `Inspect ${idx}`
                return (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => {
                      setActiveImageIdx(idx)
                    }}
                    className={`group relative flex flex-col items-center overflow-hidden rounded-xl border bg-[#041b26] p-1 transition-all ${
                      isActive
                        ? 'border-2 border-[#ff660c] ring-2 ring-[#ff660c]/30'
                        : 'border-white/15 opacity-80 hover:border-white/40 hover:opacity-100'
                    }`}
                  >
                    <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-lg bg-slate-100 p-1">
                      <Image
                        src={imgUrl}
                        alt={`${product.name} ${thumbLabel}`}
                        width={128}
                        height={128}
                        sizes="64px"
                        className="h-full w-full object-contain mix-blend-multiply"
                      />
                    </div>
                    <span
                      className={`mt-1 text-[9px] font-bold uppercase tracking-[0.1em] ${
                        isActive ? 'text-[#ff660c]' : 'text-slate-300'
                      }`}
                    >
                      {thumbLabel}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Info & Controls */}
        <div className="flex min-w-0 flex-col lg:col-span-5">
          <p className="page-kicker">{meta.eyebrow}</p>
          <h1 className="mt-3 break-words font-brush text-[clamp(2.1rem,5vw,4.3rem)] uppercase leading-[1.02] tracking-[0.02em] text-[#f8fafc]">
            {product.name}
          </h1>
          <p className="mt-4 text-2xl font-extrabold tracking-tight text-[#ff660c]">
            {formatNairaCompact(product.priceKobo)}
          </p>

          {product.description ? (
            <p className="mt-6 text-sm leading-[1.85] text-slate-300 sm:text-base">
              {product.description}
            </p>
          ) : null}

          <div className="mt-8 space-y-6 rounded-2xl border border-white/12 bg-[#041b26]/90 p-4 sm:p-6">
            <div className="rounded-xl border border-[#ff660c]/35 bg-[#ff660c]/10 px-4 py-3 text-xs leading-relaxed text-slate-200">
              <span className="font-bold uppercase tracking-[0.14em] text-[#ff660c]">
                Pre-Order Drop
              </span>{' '}
              — Full payment reserves your numbered piece. Dispatches in 2–3 weeks from Lagos.
            </div>

            {availableColors.length > 0 ? (
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
                    Select Color
                  </p>
                  {selectedColor ? (
                    <span className="text-xs font-semibold text-white">
                      {selectedColor}
                    </span>
                  ) : null}
                </div>
                <div
                  className="flex flex-wrap gap-2"
                  role="radiogroup"
                  aria-label="Select color"
                >
                  {availableColors.map((colorOpt) => {
                    const isSelected =
                      selectedColor?.toLowerCase() === colorOpt.name.toLowerCase()
                    const variantsForOpt = getVariantsForColor(
                      product.variants,
                      colorOpt.name,
                    )
                    const colorAllOos =
                      variantsForOpt.length > 0 &&
                      variantsForOpt.every(
                        (v) => v.stockQty !== null && v.stockQty <= 0,
                      )
                    return (
                      <button
                        key={colorOpt.name}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        onClick={() => handleSelectColor(colorOpt.name)}
                        className={[
                          'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition-all duration-200 active:scale-95',
                          isSelected
                            ? 'border-[#ff660c] bg-[#ff660c]/15 text-white ring-1 ring-[#ff660c]/40 shadow-[0_0_12px_rgba(255,102,12,0.2)]'
                            : 'border-white/15 bg-[#01121a] text-slate-200 hover:border-[#ff660c]/70 hover:text-white',
                          colorAllOos ? 'opacity-55' : '',
                        ].join(' ')}
                        title={
                          colorAllOos
                            ? `${colorOpt.name} (Out of stock)`
                            : colorOpt.name
                        }
                      >
                        <span
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 rounded-full border border-white/30"
                          style={{ backgroundColor: colorOpt.hex }}
                        />
                        <span className={colorAllOos ? 'line-through' : ''}>
                          {colorOpt.name}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}

            <div>
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
                Select Size
              </p>
              <SizeSelector
                variants={colorVariants}
                selectedId={selectedVariantId}
                onSelect={(id) => {
                  setSelectedVariantId(id)
                  setQty(1)
                }}
              />
            </div>

            <div>
              <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
                Quantity
              </p>
              <QtyStepper
                value={qty}
                min={1}
                max={maxQty}
                disabled={outOfStock}
                onChange={setQty}
                itemLabel={product.name}
              />
            </div>

            <div className="pt-2">
              <AddToCart
                variantId={selectedVariantId}
                qty={qty}
                disabled={outOfStock}
                label={outOfStock ? 'Out of stock' : 'Pre-Order Now'}
                priceLabel={formatNairaCompact(product.priceKobo * qty)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4 text-xs font-semibold uppercase tracking-[0.12em] text-slate-300">
              <Link className="transition-colors hover:text-[#ff660c]" href="/cart">
                View Cart →
              </Link>
              <Link className="transition-colors hover:text-[#ff660c]" href="/">
                ← Back to Collection
              </Link>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            {meta.features.map((feat, idx) => (
              <div
                key={feat}
                className="rounded-xl border border-white/10 bg-[#041b26]/70 p-3.5 text-xs font-semibold text-slate-200"
              >
                <span className="mr-2 text-[10px] font-bold text-[#ff660c]">0{idx + 1}</span>
                {feat}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Lightbox Inspection Modal */}
      {lightboxOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect ${product.name}`}
          className="fixed inset-0 z-50 flex flex-col bg-[#01121a]/95 backdrop-blur-md"
        >
          {/* Modal Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="rounded-full bg-[#ff660c] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[#01121a]">
                {currentLabel}
              </span>
              <span className="text-xs font-semibold text-slate-200 sm:text-sm">
                {product.name}
              </span>
              <span className="text-xs text-slate-400">
                {safeImageIdx + 1} / {images.length}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setLightboxZoomed((z) => !z)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#041b26] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-[#ff660c] hover:text-[#ff660c]"
              >
                {lightboxZoomed ? (
                  <>
                    <ZoomOut className="h-4 w-4" />
                    Reset Zoom
                  </>
                ) : (
                  <>
                    <ZoomIn className="h-4 w-4" />
                    Zoom In
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false)
                  setLightboxZoomed(false)
                }}
                aria-label="Close inspection gallery"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#041b26] text-slate-200 transition-colors hover:border-[#ff660c] hover:text-[#ff660c]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Modal Main Image Stage */}
          <div className="relative flex flex-1 items-center justify-center overflow-auto p-4 sm:p-8">
            <div
              onClick={() => setLightboxZoomed((z) => !z)}
              className={`relative flex max-h-[72vh] max-w-4xl items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-slate-100 p-4 sm:p-6 ${
                lightboxZoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
              }`}
            >
              <img
                src={currentImage}
                alt={`${product.name} — ${currentLabel}`}
                className={`max-h-[65vh] w-auto object-contain mix-blend-multiply transition-transform duration-300 ${
                  lightboxZoomed ? 'scale-150 sm:scale-[1.75]' : 'scale-100'
                }`}
              />
            </div>

            {images.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={handlePrevImage}
                  aria-label="Previous angle"
                  className="absolute left-4 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-[#041b26]/90 text-white transition-all hover:border-[#ff660c] hover:bg-[#ff660c] hover:text-[#01121a]"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={handleNextImage}
                  aria-label="Next angle"
                  className="absolute right-4 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-[#041b26]/90 text-white transition-all hover:border-[#ff660c] hover:bg-[#ff660c] hover:text-[#01121a]"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            ) : null}
          </div>

          {/* Modal Thumbnail Strip */}
          {images.length > 1 ? (
            <div className="border-t border-white/10 bg-[#041b26]/80 px-4 py-3">
              <div className="mx-auto flex max-w-4xl items-center justify-center gap-2.5 overflow-x-auto">
                {images.map((imgUrl, idx) => {
                  const isActive = safeImageIdx === idx
                  const thumbLabel = idx === 0 ? 'Main' : `Inspect ${idx}`
                  return (
                    <button
                      key={`modal-${imgUrl}-${idx}`}
                      type="button"
                      onClick={() => {
                        setActiveImageIdx(idx)
                        setLightboxZoomed(false)
                      }}
                      className={`flex shrink-0 flex-col items-center rounded-lg border bg-[#01121a] p-1 transition-all ${
                        isActive
                          ? 'border-2 border-[#ff660c] ring-2 ring-[#ff660c]/30'
                          : 'border-white/15 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded bg-slate-100 p-1">
                        <img
                          src={imgUrl}
                          alt={`${product.name} ${thumbLabel}`}
                          className="h-full w-full object-contain mix-blend-multiply"
                        />
                      </div>
                      <span
                        className={`mt-1 text-[9px] font-bold uppercase tracking-[0.08em] ${
                          isActive ? 'text-[#ff660c]' : 'text-slate-300'
                        }`}
                      >
                        {thumbLabel}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  )
}
