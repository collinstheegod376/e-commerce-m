'use client'

import { ChangeEvent, FormEvent, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Loader2,
  Star,
  Trash2,
} from 'lucide-react'
import { MarkdownContent } from '@/components/storefront/MarkdownContent'
import type { PageImage } from '@/lib/pages'

interface PageRecord {
  slug: 'story' | 'contact'
  title: string
  content: string
  images: PageImage[]
  updatedAt: string | null
  imagesColumnReady: boolean
}

interface ContentEditorsClientProps {
  story: PageRecord
  contact: PageRecord
}

function SinglePageEditor({ initial }: { initial: PageRecord }) {
  const isStory = initial.slug === 'story'
  const [title, setTitle] = useState(initial.title)
  const [content, setContent] = useState(initial.content)
  const [images, setImages] = useState<PageImage[]>(initial.images ?? [])
  const [preview, setPreview] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [warning, setWarning] = useState('')
  const [error, setError] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files
    if (!fileList || fileList.length === 0) return

    const files = Array.from(fileList)
    setUploading(true)
    setError('')
    setNotice('')
    setWarning('')

    try {
      const uploaded: PageImage[] = []
      for (const file of files) {
        const formData = new FormData()
        formData.append('file', file)
        formData.append('folder', 'story')

        const res = await fetch('/api/admin/uploads', {
          method: 'POST',
          body: formData,
        })
        const data = (await res.json()) as { url?: string; error?: string }
        if (!res.ok || !data.url) {
          throw new Error(data.error || `Failed to upload ${file.name}.`)
        }
        uploaded.push({ url: data.url, caption: '' })
      }

      setImages((prev) => [...prev, ...uploaded])
      setNotice(
        `Uploaded ${uploaded.length} image${uploaded.length === 1 ? '' : 's'}. Click "Save /story" to publish.`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  function updateCaption(index: number, caption: string) {
    setImages((prev) =>
      prev.map((img, i) => (i === index ? { ...img, caption } : img)),
    )
  }

  function moveImage(index: number, direction: -1 | 1) {
    const target = index + direction
    if (target < 0 || target >= images.length) return
    setImages((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  function setAsHero(index: number) {
    if (index === 0) return
    setImages((prev) => {
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.unshift(item)
      return next
    })
  }

  function removeImage(index: number) {
    setImages((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setNotice('')
    setWarning('')
    setError('')

    try {
      const payload: {
        title: string
        content: string
        images?: PageImage[]
      } = {
        title: title.trim(),
        content,
      }

      if (isStory) {
        payload.images = images.map((img) => ({
          url: img.url,
          ...(img.caption?.trim() ? { caption: img.caption.trim() } : {}),
        }))
      }

      const res = await fetch(`/api/admin/pages/${initial.slug}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = (await res.json()) as { error?: string; warning?: string }
      if (!res.ok) {
        setError(data.error || 'Could not save page.')
        return
      }
      if (data.warning) {
        setWarning(data.warning)
        return
      }
      setNotice(`Saved /${initial.slug} — live immediately on the storefront.`)
    } catch {
      setError('Network error saving page.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={handleSave}
      className="border border-[#e2e2de] bg-white p-6 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[11px] uppercase text-[#6a6a6a]">
            /{initial.slug}
          </p>
          <h2 className="text-lg font-bold tracking-[-0.03em]">
            {isStory ? 'Story Page' : 'Contact Page'}
          </h2>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPreview((p) => !p)}
            className="border border-[#d6d6d6] px-3 py-1.5 text-xs hover:border-[#030304]"
          >
            {preview ? 'Edit Markdown' : 'Preview'}
          </button>
          <Link
            href={`/${initial.slug}`}
            className="text-xs text-[#6a6a6a] underline underline-offset-4 hover:text-[#030304]"
          >
            View live →
          </Link>
        </div>
      </div>

      <label className="block">
        <span className="block text-[11px] uppercase tracking-[0.06em] text-[#6a6a6a]">
          Page Title
        </span>
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1.5 w-full border border-[#d6d6d6] px-3 py-2 text-xs outline-none focus:border-[#030304]"
        />
      </label>

      {isStory ? (
        <div className="space-y-3 border border-[#e2e2de] bg-[#fafaf8] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#030304]">
                Story Gallery Images ({images.length})
              </p>
              <p className="mt-0.5 text-[11px] text-[#6a6a6a]">
                1st image is the large hero visual; additional images form a 2-column editorial grid below.
              </p>
            </div>

            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                multiple
                onChange={handleFileSelect}
                className="hidden"
                id="story-gallery-upload"
              />
              <label
                htmlFor="story-gallery-upload"
                className={`inline-flex cursor-pointer items-center gap-1.5 border border-[#030304] bg-[#030304] px-3 py-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-white transition-colors hover:bg-[#1f1f22] ${
                  uploading ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                {uploading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Uploading…</span>
                  </>
                ) : (
                  <>
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upload Images</span>
                  </>
                )}
              </label>
            </div>
          </div>

          {!initial.imagesColumnReady ? (
            <div className="border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-900">
              <p className="font-semibold">One-time database step needed before saving images:</p>
              <p className="mt-1">
                Run <code>ALTER TABLE pages ADD COLUMN IF NOT EXISTS images JSONB NOT NULL DEFAULT &apos;[]&apos;::jsonb;</code> in Supabase SQL Editor.
              </p>
            </div>
          ) : null}

          {images.length === 0 ? (
            <p className="border border-dashed border-[#d6d6d6] bg-white px-3 py-4 text-center text-[11px] text-[#6a6a6a]">
              No custom images uploaded yet — <code>/story</code> is showing the 3 default studio photos. Upload 1 or more images above to replace them.
            </p>
          ) : (
            <div className="space-y-2.5">
              {images.map((img, index) => (
                <div
                  key={`${img.url}-${index}`}
                  className="flex flex-col gap-3 border border-[#e2e2de] bg-white p-3 sm:flex-row sm:items-center"
                >
                  <div className="relative h-20 w-24 shrink-0 overflow-hidden border border-[#e2e2de] bg-[#01121a]">
                    <img
                      src={img.url}
                      alt={img.caption || `Story image ${index + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <span
                      className={`absolute left-1 top-1 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.06em] ${
                        index === 0
                          ? 'bg-[#ff660c] text-[#01121a]'
                          : 'bg-black/75 text-white'
                      }`}
                    >
                      {index === 0 ? 'Hero' : `#${index + 1}`}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <label className="block">
                      <span className="block text-[10px] uppercase tracking-[0.06em] text-[#6a6a6a]">
                        Optional Caption
                      </span>
                      <input
                        type="text"
                        value={img.caption ?? ''}
                        onChange={(e) => updateCaption(index, e.target.value)}
                        placeholder="Leave blank for clean image-only display"
                        maxLength={240}
                        className="mt-1 w-full border border-[#d6d6d6] px-2.5 py-1.5 text-xs outline-none focus:border-[#030304]"
                      />
                    </label>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {index > 0 ? (
                      <button
                        type="button"
                        onClick={() => setAsHero(index)}
                        title="Make Hero (1st image)"
                        className="border border-[#d6d6d6] p-1.5 text-[#4a4a4a] hover:border-[#ff660c] hover:text-[#ff660c]"
                      >
                        <Star className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => moveImage(index, -1)}
                      disabled={index === 0}
                      title="Move up"
                      className="border border-[#d6d6d6] p-1.5 text-[#4a4a4a] hover:border-[#030304] hover:text-[#030304] disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveImage(index, 1)}
                      disabled={index === images.length - 1}
                      title="Move down"
                      className="border border-[#d6d6d6] p-1.5 text-[#4a4a4a] hover:border-[#030304] hover:text-[#030304] disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      title="Remove image"
                      className="border border-[#d6d6d6] p-1.5 text-[#6a6a6a] hover:border-[#ff5331] hover:text-[#ff5331]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {preview ? (
        <div className="min-h-[260px] space-y-5 border border-white/15 bg-[#01121a] p-5 text-[#f8fafc]">
          {isStory && images.length > 0 ? (
            <div className="space-y-3">
              <figure className="space-y-1.5">
                <div className="h-[220px] overflow-hidden border border-white/10">
                  <img
                    src={images[0].url}
                    alt={images[0].caption || 'Story hero preview'}
                    className="h-full w-full object-cover"
                  />
                </div>
                {images[0].caption?.trim() ? (
                  <figcaption className="text-[11px] text-white/65">
                    {images[0].caption.trim()}
                  </figcaption>
                ) : null}
              </figure>
              {images.length > 1 ? (
                <div className="grid grid-cols-2 gap-3">
                  {images.slice(1).map((img, i) => (
                    <figure key={`${img.url}-${i}`} className="space-y-1">
                      <div className="h-[120px] overflow-hidden border border-white/10">
                        <img
                          src={img.url}
                          alt={img.caption || `Story preview ${i + 2}`}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      {img.caption?.trim() ? (
                        <figcaption className="text-[11px] text-white/65">
                          {img.caption.trim()}
                        </figcaption>
                      ) : null}
                    </figure>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
          <MarkdownContent content={content} />
        </div>
      ) : (
        <label className="block">
          <span className="block text-[11px] uppercase tracking-[0.06em] text-[#6a6a6a]">
            Markdown Content
          </span>
          <textarea
            required
            rows={14}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="mt-1.5 w-full border border-[#d6d6d6] px-3 py-2 font-mono text-xs leading-relaxed outline-none focus:border-[#030304]"
          />
        </label>
      )}

      {error ? <p className="text-xs text-[#ff5331]">{error}</p> : null}
      {warning ? <p className="text-xs text-amber-700">{warning}</p> : null}
      {notice ? <p className="text-xs text-emerald-700">{notice}</p> : null}

      <button
        type="submit"
        disabled={saving || uploading}
        aria-busy={saving}
        className="inline-flex items-center gap-2 bg-[#030304] px-5 py-2.5 text-xs font-medium uppercase tracking-[0.06em] text-white hover:bg-[#1f1f22] active:scale-[0.99] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {saving ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin text-white" aria-hidden="true" />
            <span>Saving…</span>
          </>
        ) : (
          `Save /${initial.slug}`
        )}
      </button>
    </form>
  )
}

export function ContentEditorsClient({ story, contact }: ContentEditorsClientProps) {
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <SinglePageEditor initial={story} />
      <SinglePageEditor initial={contact} />
    </div>
  )
}
