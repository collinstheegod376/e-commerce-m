import { getEditorialPage } from '@/lib/pages'
import { ContentEditorsClient } from '@/components/admin/ContentEditorsClient'

export const dynamic = 'force-dynamic'

export default async function AdminContentPage() {
  const [storyPage, contactPage] = await Promise.all([
    getEditorialPage('story'),
    getEditorialPage('contact'),
  ])

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] uppercase tracking-[0.08em] text-[#6a6a6a]">
          Editorial CMS
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-[-0.04em]">Content Pages</h1>
        <p className="mt-1 text-xs text-[#6a6a6a]">
          Edit markdown and editorial gallery images rendered on <code>/story</code> and{' '}
          <code>/contact</code>.
        </p>
      </div>

      <ContentEditorsClient
        story={{
          slug: 'story',
          title: storyPage.title,
          content: storyPage.content,
          images: storyPage.images,
          updatedAt: storyPage.updatedAt?.toISOString() ?? null,
          imagesColumnReady: storyPage.imagesColumnReady,
        }}
        contact={{
          slug: 'contact',
          title: contactPage.title,
          content: contactPage.content,
          images: contactPage.images,
          updatedAt: contactPage.updatedAt?.toISOString() ?? null,
          imagesColumnReady: contactPage.imagesColumnReady,
        }}
      />
    </div>
  )
}
