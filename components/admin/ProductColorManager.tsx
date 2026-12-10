'use client'

import { ChangeEvent, DragEvent, useRef, useState } from 'react'
import {
  ImagePlus,
  Loader2,
  Palette,
  Plus,
  Star,
  Trash2,
  Upload,
} from 'lucide-react'
import { normalizeHex, type ProductColorOption } from '@/lib/product-colors'

const MAX_FILE_SIZE_BYTES = 8 * 1024 * 1024 // 8MB per file
const ACCEPTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
])
const ACCEPT_ATTR = 'image/jpeg,image/png,image/webp,image/avif'

export const COLOR_SWATCH_PRESETS = [
  { name: 'Black', hex: '#0a0a0a' },
  { name: 'White', hex: '#f8fafc' },
  { name: 'Orange', hex: '#ff660c' },
  { name: 'Red', hex: '#dc2626' },
  { name: 'Navy', hex: '#0f172a' },
  { name: 'Olive', hex: '#3f6212' },
  { name: 'Sand', hex: '#d6c5b3' },
  { name: 'Slate', hex: '#475569' },
] as const

interface ProductColorManagerProps {
  colors: ProductColorOption[]
  onChange: (colors: ProductColorOption[]) => void
  disabled?: boolean
}

function toColorInputHex(hex: string): string {
  const trimmed = hex.trim()
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase()
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1]
    const g = trimmed[2]
    const b = trimmed[3]
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  return '#0a0a0a'
}

async function uploadColorImageFile(file: File): Promise<string> {
  if (!ACCEPTED_MIME_TYPES.has(file.type)) {
    throw new Error(
      `"${file.name}" has an unsupported format. Use JPEG, PNG, WebP, or AVIF.`,
    )
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 8MB maximum file size.`)
  }

  const formData = new FormData()
  formData.append('file', file)

  const res = await fetch('/api/admin/uploads', {
    method: 'POST',
    body: formData,
  })

  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
  if (!res.ok || !data.url) {
    throw new Error(data.error || `Failed to upload "${file.name}".`)
  }

  return data.url
}

interface ColorOptionCardProps {
  color: ProductColorOption
  index: number
  disabled: boolean
  onUpdate: (next: ProductColorOption) => void
  onDelete: () => void
}

function ColorOptionCard({
  color,
  index,
  disabled,
  onUpdate,
  onDelete,
}: ColorOptionCardProps) {
  const primaryInputRef = useRef<HTMLInputElement | null>(null)
  const extraInputRef = useRef<HTMLInputElement | null>(null)

  const [uploadingStatus, setUploadingStatus] = useState<string | null>(null)
  const [uploadError, setUploadError] = useState('')
  const [dragOverZone, setDragOverZone] = useState<'primary' | 'extra' | null>(null)

  const isBusy = disabled || uploadingStatus !== null
  const primaryImage = color.images[0] ?? null
  const extraImages = color.images.slice(1)
  const pickerHex = toColorInputHex(color.hex)

  async function handleUploadFiles(
    fileList: FileList | File[],
    mode: 'primary' | 'append',
  ) {
    const files = Array.from(fileList)
    if (files.length === 0) return

    setUploadError('')
    const uploadedUrls: string[] = []

    try {
      for (let i = 0; i < files.length; i++) {
        setUploadingStatus(
          files.length > 1
            ? `Uploading image ${i + 1} of ${files.length}…`
            : mode === 'primary'
              ? 'Uploading primary color image…'
              : 'Uploading color image…',
        )
        const url = await uploadColorImageFile(files[i])
        uploadedUrls.push(url)
      }

      if (uploadedUrls.length > 0) {
        if (mode === 'primary') {
          const [firstUrl, ...restUrls] = uploadedUrls
          const nextImages =
            color.images.length > 0
              ? [firstUrl, ...color.images.slice(1), ...restUrls]
              : [firstUrl, ...restUrls]
          onUpdate({ ...color, images: nextImages })
        } else {
          onUpdate({ ...color, images: [...color.images, ...uploadedUrls] })
        }
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Image upload failed.')
      if (uploadedUrls.length > 0) {
        if (mode === 'primary') {
          const [firstUrl, ...restUrls] = uploadedUrls
          const nextImages =
            color.images.length > 0
              ? [firstUrl, ...color.images.slice(1), ...restUrls]
              : [firstUrl, ...restUrls]
          onUpdate({ ...color, images: nextImages })
        } else {
          onUpdate({ ...color, images: [...color.images, ...uploadedUrls] })
        }
      }
    } finally {
      setUploadingStatus(null)
    }
  }

  function handlePrimaryFileChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) {
      void handleUploadFiles(e.target.files, 'primary')
    }
    e.target.value = ''
  }

  function handleExtraFileChange(e: ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) {
      void handleUploadFiles(e.target.files, 'append')
    }
    e.target.value = ''
  }

  function handleSetAsPrimary(imageIdx: number) {
    if (imageIdx <= 0 || imageIdx >= color.images.length) return
    const next = [...color.images]
    const chosen = next[imageIdx]
    next[imageIdx] = next[0]
    next[0] = chosen
    onUpdate({ ...color, images: next })
  }

  function handleRemoveImage(imageIdx: number) {
    const next = color.images.filter((_, i) => i !== imageIdx)
    onUpdate({ ...color, images: next })
  }

  function handleDragOver(e: DragEvent<HTMLElement>, zone: 'primary' | 'extra') {
    e.preventDefault()
    if (!isBusy) setDragOverZone(zone)
  }

  function handleDragLeave(e: DragEvent<HTMLElement>) {
    e.preventDefault()
    setDragOverZone(null)
  }

  function handleDrop(e: DragEvent<HTMLElement>, zone: 'primary' | 'extra') {
    e.preventDefault()
    setDragOverZone(null)
    if (isBusy) return
    const files = e.dataTransfer.files
    if (files?.length) {
      void handleUploadFiles(files, zone === 'primary' ? 'primary' : 'append')
    }
  }

  return (
    <div className="border border-[#e2e2de] bg-[#fafaf8] p-4 space-y-4">
      {/* Hidden File Inputs */}
      <input
        ref={primaryInputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        onChange={handlePrimaryFileChange}
        className="hidden"
        disabled={isBusy}
      />
      <input
        ref={extraInputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        onChange={handleExtraFileChange}
        className="hidden"
        disabled={isBusy}
      />

      {/* Top Bar: Swatch Preview + Color Name + Hex Picker + Delete */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#ecece8] pb-3.5">
        <div className="flex items-center gap-2.5">
          <span
            className="h-6 w-6 shrink-0 rounded-full border border-[#c8c8c4] shadow-inner"
            style={{ backgroundColor: pickerHex }}
            title={color.name || `Color ${index + 1}`}
          />
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#030304]">
              {color.name.trim() || `Color Option ${index + 1}`}
            </span>
            <span className="ml-2 font-mono text-[10px] uppercase text-[#757575]">
              {pickerHex}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={isBusy}
          onClick={onDelete}
          className="inline-flex items-center gap-1 border border-[#d6d6d6] bg-white px-2.5 py-1 text-[11px] font-medium text-red-700 hover:border-red-500 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete Color
        </button>
      </div>

      {/* Name + Swatch Picker + Presets */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <label className="block md:col-span-5">
          <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-[#6a6a6a]">
            Color Name *
          </span>
          <input
            type="text"
            maxLength={60}
            value={color.name}
            disabled={disabled}
            onChange={(e) => onUpdate({ ...color, name: e.target.value })}
            placeholder="e.g. Obsidian Black, Crimson Red, Midnight Petrol"
            className="mt-1.5 w-full border border-[#d6d6d6] bg-white px-3 py-2 text-xs text-[#030304] outline-none focus:border-[#030304] disabled:opacity-60"
          />
        </label>

        <div className="md:col-span-7 space-y-2">
          <span className="block text-[11px] font-medium uppercase tracking-[0.06em] text-[#6a6a6a]">
            Color Swatch &amp; Hex Code
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex cursor-pointer items-center gap-2 border border-[#d6d6d6] bg-white px-2 py-1 focus-within:border-[#030304]">
              <input
                type="color"
                aria-label={`Pick swatch color for ${color.name || `color ${index + 1}`}`}
                value={pickerHex}
                disabled={disabled}
                onChange={(e) =>
                  onUpdate({ ...color, hex: e.target.value.toLowerCase() })
                }
                className="h-6 w-7 cursor-pointer border-0 bg-transparent p-0"
              />
              <input
                type="text"
                aria-label={`Hex code for ${color.name || `color ${index + 1}`}`}
                value={color.hex}
                disabled={disabled}
                onChange={(e) => onUpdate({ ...color, hex: e.target.value })}
                onBlur={(e) =>
                  onUpdate({
                    ...color,
                    hex: normalizeHex(e.target.value, pickerHex),
                  })
                }
                placeholder="#000000"
                maxLength={7}
                className="w-20 bg-transparent font-mono text-xs text-[#030304] outline-none"
              />
            </label>

            <div className="flex flex-wrap items-center gap-1.5">
              {COLOR_SWATCH_PRESETS.map((preset) => {
                const isActive = pickerHex === preset.hex.toLowerCase()
                return (
                  <button
                    key={preset.name}
                    type="button"
                    disabled={disabled}
                    title={`${preset.name} (${preset.hex})`}
                    aria-label={`Use preset ${preset.name} ${preset.hex}`}
                    onClick={() =>
                      onUpdate({
                        ...color,
                        hex: preset.hex,
                        name: color.name.trim() ? color.name : preset.name,
                      })
                    }
                    className={`flex h-7 w-7 items-center justify-center rounded-full border transition-transform hover:scale-110 disabled:opacity-50 ${
                      isActive
                        ? 'border-[#ff660c] ring-2 ring-[#ff660c]/40'
                        : 'border-[#c8c8c4]'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                  >
                    <span className="sr-only">{preset.name}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Upload Status / Error */}
      {uploadingStatus ? (
        <div className="flex items-center gap-2 border border-[#030304]/20 bg-white px-3 py-2 text-xs font-medium text-[#030304]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#ff660c]" />
          <span>{uploadingStatus}</span>
        </div>
      ) : null}

      {uploadError ? (
        <div
          role="alert"
          className="border-l-2 border-[#ff5331] bg-[#fff5f2] px-3 py-2 text-xs text-[#030304]"
        >
          {uploadError}
        </div>
      ) : null}

      {/* Per-Color Photography */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Primary Color Image */}
        <div
          onDragOver={(e) => handleDragOver(e, 'primary')}
          onDragLeave={handleDragLeave}
          onDrop={(e) => handleDrop(e, 'primary')}
          className={`border p-3 transition-colors lg:col-span-5 ${
            dragOverZone === 'primary'
              ? 'border-[#ff660c] bg-[#fff8f4]'
              : 'border-[#e2e2de] bg-white'
          }`}
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 bg-[#030304] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-white">
              <Star className="h-2.5 w-2.5 fill-[#ff660c] text-[#ff660c]" />
              Primary Color Image
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => primaryInputRef.current?.click()}
                className="inline-flex items-center gap-1 border border-[#030304] bg-[#030304] px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.04em] text-white hover:bg-[#1f1f22] disabled:opacity-50"
              >
                <Upload className="h-3 w-3" />
                {primaryImage ? 'Replace' : 'Upload'}
              </button>
              {primaryImage ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleRemoveImage(0)}
                  aria-label="Remove primary color image"
                  className="inline-flex items-center border border-[#d6d6d6] bg-white px-2 py-1 text-[10px] text-red-700 hover:border-red-500 disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          </div>

          {primaryImage ? (
            <div className="flex h-40 w-full items-center justify-center overflow-hidden border border-[#ecece8] bg-[#fafaf8] p-2">
              <img
                src={primaryImage}
                alt={`${color.name || 'Color'} primary preview`}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => primaryInputRef.current?.click()}
              className="flex h-40 w-full flex-col items-center justify-center gap-1.5 border border-dashed border-[#c8c8c4] bg-[#fafaf8] px-3 text-center transition-colors hover:border-[#030304] hover:bg-white disabled:opacity-50"
            >
              <Upload className="h-5 w-5 text-[#6a6a6a]" />
              <span className="text-[11px] font-semibold text-[#030304]">
                Click or drag Primary Image
              </span>
              <span className="text-[10px] text-[#757575]">
                Shown when shoppers pick this color
              </span>
            </button>
          )}
        </div>

        {/* Additional Color Inspection Images */}
        <div
          onDragOver={(e) => handleDragOver(e, 'extra')}
          onDragLeave={handleDragLeave}
          onDrop={(e) => handleDrop(e, 'extra')}
          className={`border p-3 transition-colors lg:col-span-7 ${
            dragOverZone === 'extra'
              ? 'border-[#ff660c] bg-[#fff8f4]'
              : 'border-[#e2e2de] bg-white'
          }`}
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#030304]">
                Additional Color Images ({extraImages.length})
              </span>
              <p className="text-[10px] text-[#757575]">
                Optional extra angles for this colorway.
              </p>
            </div>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => extraInputRef.current?.click()}
              className="inline-flex items-center gap-1 border border-[#030304] px-2.5 py-1 text-[10px] font-medium uppercase tracking-[0.04em] text-[#030304] hover:bg-[#030304] hover:text-white disabled:opacity-50"
            >
              <ImagePlus className="h-3 w-3" />
              + Add Images
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {extraImages.map((url, offset) => {
              const globalIdx = offset + 1
              return (
                <div
                  key={`${url}-${globalIdx}`}
                  className="flex flex-col border border-[#e2e2de] bg-[#fafaf8]"
                >
                  <div className="flex h-24 items-center justify-center bg-white p-1.5">
                    <img
                      src={url}
                      alt={`${color.name || 'Color'} angle ${offset + 1}`}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="mt-auto flex items-center gap-1 border-t border-[#ecece8] p-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSetAsPrimary(globalIdx)}
                      title="Swap into Primary Color Image"
                      className="flex-1 inline-flex items-center justify-center gap-1 border border-[#030304] bg-white px-1.5 py-1 text-[10px] font-semibold uppercase tracking-[0.03em] text-[#030304] hover:bg-[#030304] hover:text-white disabled:opacity-45"
                    >
                      <Star className="h-2.5 w-2.5" />
                      Set as Primary
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleRemoveImage(globalIdx)}
                      aria-label={`Remove color image ${offset + 1}`}
                      className="inline-flex items-center justify-center border border-[#d6d6d6] bg-white px-1.5 py-1 text-[10px] text-red-700 hover:border-red-500 disabled:opacity-45"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )
            })}

            <button
              type="button"
              disabled={isBusy}
              onClick={() => extraInputRef.current?.click()}
              className="flex min-h-[126px] flex-col items-center justify-center gap-1.5 border border-dashed border-[#c8c8c4] bg-[#fafaf8] p-3 text-center transition-colors hover:border-[#030304] hover:bg-white disabled:opacity-50"
            >
              <ImagePlus className="h-4 w-4 text-[#030304]" />
              <span className="text-[10px] font-semibold text-[#030304]">
                + Add Angle
              </span>
              <span className="text-[10px] text-[#757575]">Drag or click</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ProductColorManager({
  colors,
  onChange,
  disabled = false,
}: ProductColorManagerProps) {
  function handleAddColor() {
    // Pick the first preset hex not already used, or default to Black
    const usedHexes = new Set(colors.map((c) => c.hex.toLowerCase()))
    const nextPreset =
      COLOR_SWATCH_PRESETS.find((p) => !usedHexes.has(p.hex.toLowerCase())) ??
      COLOR_SWATCH_PRESETS[0]

    onChange([
      ...colors,
      {
        name: '',
        hex: nextPreset.hex,
        images: [],
      },
    ])
  }

  function handleUpdateColor(index: number, next: ProductColorOption) {
    onChange(colors.map((item, i) => (i === index ? next : item)))
  }

  function handleDeleteColor(index: number) {
    onChange(colors.filter((_, i) => i !== index))
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em] text-[#030304]">
            <Palette className="h-4 w-4 text-[#ff660c]" />
            Product Colors &amp; Per-Color Photography (Optional)
          </h3>
          <p className="mt-0.5 text-[11px] text-[#757575]">
            Add color swatches and dedicated photos for multi-color garments. Leave empty for single-color pieces.
          </p>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={handleAddColor}
          className="inline-flex items-center gap-1.5 border border-[#030304] bg-[#030304] px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.05em] text-white hover:bg-[#1f1f22] disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Color Option
        </button>
      </div>

      {colors.length > 0 ? (
        <div className="space-y-4">
          {colors.map((color, idx) => (
            <ColorOptionCard
              key={idx}
              color={color}
              index={idx}
              disabled={disabled}
              onUpdate={(next) => handleUpdateColor(idx, next)}
              onDelete={() => handleDeleteColor(idx)}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 border border-dashed border-[#d6d6d6] bg-[#fafaf8] px-4 py-8 text-center">
          <Palette className="h-5 w-5 text-[#757575]" />
          <p className="text-xs font-medium text-[#030304]">
            No color options configured (Single-Color Product)
          </p>
          <p className="max-w-md text-[11px] text-[#757575]">
            This piece will use its main photography above. Click &ldquo;Add Color Option&rdquo; if it comes in multiple colorways.
          </p>
        </div>
      )}
    </div>
  )
}
