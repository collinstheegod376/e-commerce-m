import { NextResponse, type NextRequest } from 'next/server'
import { createServerClient, type CookieOptions } from '@supabase/ssr'

const PUBLIC_EXACT_PATHS = new Set([
  '/story',
  '/contact',
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/auth/confirm',
  '/auth/confirmed',
  '/robots.txt',
  '/sitemap.xml',
  '/llms.txt',
  '/llms-full.txt',
  '/humans.txt',
  '/.well-known/security.txt',
  '/api/paystack/webhook',
  '/favicon.ico',
  '/favicon.png',
])

const PUBLIC_PREFIXES = [
  '/api/auth/',
  '/api/pages/',
  '/_next/',
  '/_vercel/',
  '/assets/',
  '/fonts/',
  '/.well-known/',
]

const PROTECTED_EXACT_PATHS = new Set([
  '/',
  '/products',
  '/cart',
  '/profile',
  '/orders',
  '/admin',
])

const PROTECTED_PREFIXES = [
  '/products/',
  '/cart/',
  '/profile/',
  '/orders/',
  '/admin/',
  '/api/',
]

function isStaticFilePath(pathname: string): boolean {
  return (
    !pathname.startsWith('/api/') &&
    !pathname.startsWith('/admin/') &&
    /\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|glb|woff2?|css|js|map|txt|xml)$/i.test(pathname)
  )
}

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) return true
  if (PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true
  // Google Search Console HTML verification files at root (e.g. /google1234abcd.html)
  if (/^\/google[a-z0-9]+\.html$/i.test(pathname)) {
    return true
  }
  // Static file extensions served from public/ (never bypass /api/ or /admin/ routes)
  if (isStaticFilePath(pathname)) {
    return true
  }
  return false
}

function isProtectedPath(pathname: string): boolean {
  if (PROTECTED_EXACT_PATHS.has(pathname)) return true
  return PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix))
}

function isAdminPath(pathname: string): boolean {
  return (
    pathname === '/admin' ||
    pathname.startsWith('/admin/') ||
    pathname === '/api/admin' ||
    pathname.startsWith('/api/admin/')
  )
}

/**
 * Pure helper determining whether middleware can skip the Supabase Auth network lookup.
 * - Always skips for `/api/paystack/webhook`, static file extensions, and static/crawl paths.
 * - Skips for public/non-protected routes when no Supabase auth cookie (`sb-*`) is present.
 * - Never skips for protected routes (`/`, `/products*`, `/cart*`, `/profile*`, `/orders*`, `/admin*`, `/api/*`).
 */
export function shouldSkipAuthLookup(pathname: string, hasAuthCookie: boolean): boolean {
  if (
    pathname === '/api/paystack/webhook' ||
    isStaticFilePath(pathname) ||
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/_vercel/') ||
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/.well-known/') ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.png' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/llms.txt' ||
    pathname === '/llms-full.txt' ||
    pathname === '/humans.txt' ||
    /^\/google[a-z0-9]+\.html$/i.test(pathname)
  ) {
    return true
  }

  const publicRoute = isPublicPath(pathname)
  const protectedRoute = !publicRoute && isProtectedPath(pathname)

  if (!protectedRoute && !hasAuthCookie) {
    return true
  }

  return false
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl

  // Skip middleware overhead for static assets, crawl/discovery files & Vercel beacons
  if (
    pathname.startsWith('/_next/') ||
    pathname.startsWith('/_vercel/') ||
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/.well-known/') ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.png' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/llms.txt' ||
    pathname === '/llms-full.txt' ||
    pathname === '/humans.txt' ||
    /^\/google[a-z0-9]+\.html$/i.test(pathname)
  ) {
    return NextResponse.next()
  }

  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  // Allow webhook, public pages, and unknown paths (so Next.js serves real 404s) cleanly
  const isApi = pathname.startsWith('/api/')
  const publicRoute = isPublicPath(pathname)
  const protectedRoute = !publicRoute && isProtectedPath(pathname)

  // Skip Supabase Auth network round-trip for webhooks, static files, and unauthenticated public routes
  const hasAuthCookie = request.cookies.getAll().some((cookie) => cookie.name.startsWith('sb-'))
  if (shouldSkipAuthLookup(pathname, hasAuthCookie)) {
    return response
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    if (!protectedRoute) return response
    if (isApi) {
      return NextResponse.json(
        { error: 'Supabase environment variables are not configured.', code: 'SERVER_MISCONFIGURED' },
        { status: 503 },
      )
    }
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    loginUrl.searchParams.set('next', `${pathname}${search}`)
    return NextResponse.redirect(loginUrl)
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value)
        }
        response = NextResponse.next({
          request: {
            headers: request.headers,
          },
        })
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options)
        }
      },
    },
  })

  // Refresh Supabase session cookie on every request
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!protectedRoute) {
    return response
  }

  // Members-only routes require authentication
  if (!user) {
    if (isApi) {
      return NextResponse.json(
        { error: 'Authentication required. Please sign in.', code: 'UNAUTHORIZED' },
        { status: 401 },
      )
    }
    const loginUrl = request.nextUrl.clone()
    loginUrl.pathname = '/login'
    const nextTarget = `${pathname}${search}`
    if (nextTarget && nextTarget !== '/') {
      loginUrl.searchParams.set('next', nextTarget)
    }
    return NextResponse.redirect(loginUrl)
  }

  // Admin gate: /admin/* and /api/admin/* require role === 'admin'
  if (isAdminPath(pathname)) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    const isAdmin = profile?.role === 'admin'
    if (!isAdmin) {
      if (isApi) {
        return NextResponse.json(
          { error: 'Admin access required.', code: 'FORBIDDEN' },
          { status: 403 },
        )
      }
      const homeUrl = request.nextUrl.clone()
      homeUrl.pathname = '/'
      homeUrl.search = ''
      return NextResponse.redirect(homeUrl)
    }
  }

  return response
}

export const config = {
  matcher: [
    /*
     * Match all request paths except Next.js internals, Vercel Analytics/Speed Insights, & static favicons.
     */
    '/((?!_next/static|_next/image|_vercel|favicon.ico|favicon.png).*)',
  ],
}
