import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { getUser } from '@/lib/auth'
import { getCartResponse } from '@/lib/cart'
import { DEFAULT_STORY_IMAGES, getEditorialPage } from '@/lib/pages'
import { canonicalUrl } from '@/lib/seo'
import { StorefrontHeader } from '@/components/storefront/StorefrontHeader'
import { MarkdownContent } from '@/components/storefront/MarkdownContent'
import { Breadcrumbs } from '@/components/storefront/Breadcrumbs'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Our Story — Maison Kriss Studio',
  description:
    'Discover the story behind Maison Kriss, an independent contemporary clothing and object studio crafting heavyweight garments in numbered runs.',
  alternates: {
    canonical: canonicalUrl('/story'),
  },
}

export default async function StoryPage() {
  const user = await getUser()

  const [page, cart] = await Promise.all([
    getEditorialPage('story'),
    user ? getCartResponse(user.id) : Promise.resolve({ items: [] }),
  ])

  const cartCount = cart.items.reduce((sum, item) => sum + item.qty, 0)
  const isCustomGallery = page.images.length > 0
  const galleryImages = isCustomGallery ? page.images : DEFAULT_STORY_IMAGES
  const [heroImage, ...gridImages] = galleryImages

  return (
    <main className="storefront inner-page">
      <img className="guide-lines" src="/assets/b6522.svg" alt="" width={1200} height={800} />
      <StorefrontHeader
        initialCartCount={cartCount}
        isAdmin={user?.role === 'admin'}
        userName={user?.name}
        isAuthenticated={Boolean(user)}
      />
      <section className="page-shell stories-page">
        <Breadcrumbs
          items={[
            { label: 'Maison Kriss', href: '/story' },
            { label: 'Our Story', href: '/story' },
          ].slice(1)}
        />
        <p className="page-kicker">Editorial / Archive</p>
        <div className="page-title-row">
          <h1>{page.title || 'Our Story'}</h1>
          <span>Maison Kriss Studio</span>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-8 sm:mt-12 sm:gap-12 lg:grid-cols-12">
          <div className="min-w-0 space-y-4 sm:space-y-6 lg:col-span-5">
            {heroImage ? (
              <figure className="space-y-2">
                <div className="story-visual h-[280px] overflow-hidden !p-0 sm:h-[400px]">
                  <Image
                    src={heroImage.url}
                    alt={heroImage.caption || 'Maison Kriss Studio editorial visual'}
                    width={1000}
                    height={1000}
                    priority
                    sizes="(max-width: 1024px) 100vw, 42vw"
                    className="h-full w-full object-cover"
                  />
                </div>
                {isCustomGallery && heroImage.caption ? (
                  <figcaption className="text-xs leading-relaxed tracking-[0.02em] text-slate-400">
                    {heroImage.caption}
                  </figcaption>
                ) : null}
              </figure>
            ) : null}

            {gridImages.length > 0 ? (
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                {gridImages.map((img, index) => (
                  <figure key={`${img.url}-${index}`} className="space-y-1.5">
                    <div className="story-visual h-[160px] overflow-hidden !p-0 sm:h-[210px]">
                      <Image
                        src={img.url}
                        alt={img.caption || `Maison Kriss editorial image ${index + 2}`}
                        width={600}
                        height={600}
                        sizes="(max-width: 1024px) 50vw, 20vw"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    {isCustomGallery && img.caption ? (
                      <figcaption className="text-[11px] leading-snug tracking-[0.02em] text-slate-400">
                        {img.caption}
                      </figcaption>
                    ) : null}
                  </figure>
                ))}
              </div>
            ) : null}
          </div>

          <div className="min-w-0 break-words [overflow-wrap:anywhere] lg:col-span-7">
            <MarkdownContent
              content={
                page.content ||
                'Maison Kriss is an independent contemporary clothing studio.'
              }
            />
            <div className="mt-8 flex flex-wrap items-center gap-4 sm:mt-10 sm:gap-6">
              <Link
                href={user ? '/' : '/login'}
                className="primary-action !mt-0 inline-flex min-h-[44px] items-center justify-center text-center"
              >
                {user ? 'Explore Collection' : 'Member Sign In'}
              </Link>
              <Link href="/contact" className="story-link inline-flex min-h-[44px] items-center">
                Contact Studio
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
