import type { Metadata } from 'next'
import { getCachedActiveProducts } from '@/lib/catalog-cache'
import { requireUser } from '@/lib/auth'
import { getCartCount } from '@/lib/cart'
import { canonicalUrl } from '@/lib/seo'
import { StorefrontHeader } from '@/components/storefront/StorefrontHeader'
import { HeroShowcase } from '@/components/storefront/HeroShowcase'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Maison Kriss — Contemporary Clothing',
  description:
    'Members-only Nigerian contemporary design & streetwear studio. Heavyweight garments, editorial craft, and numbered releases.',
  alternates: {
    canonical: canonicalUrl('/'),
  },
}

export default async function HomePage() {
  const user = await requireUser('/')

  const [products, cartCount] = await Promise.all([
    getCachedActiveProducts(),
    getCartCount(user.id),
  ])

  return (
    <main className="relative min-h-screen bg-[#01121a] text-[#f8fafc]">
      <StorefrontHeader
        initialCartCount={cartCount}
        isAdmin={user.role === 'admin'}
        userName={user.name}
      />
      <HeroShowcase products={products} />
    </main>
  )
}
