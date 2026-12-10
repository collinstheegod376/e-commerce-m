import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { requireApiAdmin } from '@/lib/auth'
import { ApiError, handleRouteError } from '@/lib/http'
import { getEditorialPage, upsertEditorialPage } from '@/lib/pages'

const ALLOWED_SLUGS = new Set(['story', 'contact'])

const pageImageSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1)
    .max(2000)
    .refine(
      (val) => val.startsWith('https://') || val.startsWith('http://') || val.startsWith('/'),
      'Image URL must be an http(s) URL or a relative path.',
    ),
  caption: z.string().trim().max(240).optional(),
})

const patchPageSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(160),
  content: z.string().min(1, 'Content is required').max(50000),
  images: z.array(pageImageSchema).max(30).optional(),
})

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    await requireApiAdmin()
    const { slug } = await context.params

    if (!ALLOWED_SLUGS.has(slug)) {
      throw new ApiError(404, 'Unsupported page slug.', 'NOT_FOUND')
    }

    const page = await getEditorialPage(slug as 'story' | 'contact')
    return NextResponse.json({ page })
  } catch (err) {
    return handleRouteError(err, 'admin/pages/[slug]:GET')
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    await requireApiAdmin()
    const { slug } = await context.params

    if (!ALLOWED_SLUGS.has(slug)) {
      throw new ApiError(404, 'Unsupported page slug.', 'NOT_FOUND')
    }

    const body = patchPageSchema.parse(await request.json())
    const { page, imagesSaved } = await upsertEditorialPage({
      slug: slug as 'story' | 'contact',
      title: body.title,
      content: body.content,
      images: body.images,
    })

    if (body.images && body.images.length > 0 && !imagesSaved) {
      return NextResponse.json(
        {
          page,
          warning:
            'Title and text were saved, but the images column is not yet added to the database. Run supabase/migrations/0003_page_images.sql in Supabase SQL Editor and click Save again.',
        },
        { status: 200 },
      )
    }

    return NextResponse.json({ page })
  } catch (err) {
    return handleRouteError(err, 'admin/pages/[slug]:PATCH')
  }
}
