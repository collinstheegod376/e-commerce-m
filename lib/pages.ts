import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export interface PageImage {
  url: string
  caption?: string
}

export interface EditorialPageData {
  slug: 'story' | 'contact'
  title: string
  content: string
  images: PageImage[]
  updatedAt: Date | null
  imagesColumnReady: boolean
}

export const DEFAULT_STORY_IMAGES: PageImage[] = [
  {
    url: '/assets/hoodie-urban-legacy.jpg',
    caption: 'Maison Kriss Urban Legacy Hoodie',
  },
  {
    url: '/assets/t-shirt-truth-seeker-v2.jpg',
    caption: 'Truth Seeker Tee',
  },
  {
    url: '/assets/jorts-maison-kriss-product.jpg',
    caption: 'Maison Kriss Jorts',
  },
]

export function parsePageImages(raw: unknown): PageImage[] {
  if (!Array.isArray(raw)) return []
  const cleaned: PageImage[] = []
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      cleaned.push({ url: item.trim() })
    } else if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>
      const url = typeof record.url === 'string' ? record.url.trim() : ''
      if (!url) continue
      const caption =
        typeof record.caption === 'string' && record.caption.trim()
          ? record.caption.trim()
          : undefined
      cleaned.push(caption ? { url, caption } : { url })
    }
  }
  return cleaned
}

function isMissingImagesColumnError(err: unknown): boolean {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2022') {
    return true
  }
  if (err instanceof Error) {
    const msg = err.message.toLowerCase()
    return msg.includes('images') && (msg.includes('does not exist') || msg.includes('column'))
  }
  return false
}

export async function getEditorialPage(slug: 'story' | 'contact'): Promise<EditorialPageData> {
  const defaultTitle = slug === 'story' ? 'Our Story' : 'Contact'
  try {
    const page = await prisma.page.findUnique({ where: { slug } })
    if (!page) {
      return {
        slug,
        title: defaultTitle,
        content: '',
        images: [],
        updatedAt: null,
        imagesColumnReady: true,
      }
    }
    return {
      slug,
      title: page.title,
      content: page.content,
      images: parsePageImages(page.images),
      updatedAt: page.updatedAt,
      imagesColumnReady: true,
    }
  } catch (err) {
    if (!isMissingImagesColumnError(err)) throw err
    const page = await prisma.page.findUnique({
      where: { slug },
      select: { slug: true, title: true, content: true, updatedAt: true },
    })
    return {
      slug,
      title: page?.title ?? defaultTitle,
      content: page?.content ?? '',
      images: [],
      updatedAt: page?.updatedAt ?? null,
      imagesColumnReady: false,
    }
  }
}

export async function upsertEditorialPage(input: {
  slug: 'story' | 'contact'
  title: string
  content: string
  images?: PageImage[]
}): Promise<{ page: EditorialPageData; imagesSaved: boolean }> {
  const normalizedImages = input.images ? parsePageImages(input.images) : undefined
  const jsonImages =
    normalizedImages !== undefined
      ? (normalizedImages.map((img) =>
          img.caption ? { url: img.url, caption: img.caption } : { url: img.url },
        ) as Prisma.InputJsonValue)
      : undefined

  try {
    const page = await prisma.page.upsert({
      where: { slug: input.slug },
      update: {
        title: input.title,
        content: input.content,
        ...(jsonImages !== undefined ? { images: jsonImages } : {}),
      },
      create: {
        slug: input.slug,
        title: input.title,
        content: input.content,
        images: jsonImages ?? [],
      },
    })
    return {
      page: {
        slug: input.slug,
        title: page.title,
        content: page.content,
        images: parsePageImages(page.images),
        updatedAt: page.updatedAt,
        imagesColumnReady: true,
      },
      imagesSaved: true,
    }
  } catch (err) {
    if (!isMissingImagesColumnError(err)) throw err
    // Fallback: save title and content even if the `images` column hasn't been added yet
    const page = await prisma.page.upsert({
      where: { slug: input.slug },
      update: { title: input.title, content: input.content },
      create: { slug: input.slug, title: input.title, content: input.content },
      select: { slug: true, title: true, content: true, updatedAt: true },
    })
    return {
      page: {
        slug: input.slug,
        title: page.title,
        content: page.content,
        images: [],
        updatedAt: page.updatedAt,
        imagesColumnReady: false,
      },
      imagesSaved: false,
    }
  }
}
