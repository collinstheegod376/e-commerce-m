import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import { createServerSupabaseClient, createServiceRoleClient } from '@/lib/supabase/server'
import { ensureProfileForAuthUser } from '@/lib/auth'
import { checkRateLimit, extractClientIp, rateLimitHeaders } from '@/lib/rate-limit'
import { handleRouteError, jsonError } from '@/lib/http'

const signupSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
})

export async function POST(request: NextRequest) {
  try {
    const body = signupSchema.parse(await request.json())
    const ip = extractClientIp(request.headers)

    const limit = await checkRateLimit(`signup:${ip}:${body.email}`, 5, 60)
    if (!limit.allowed) {
      return jsonError(
        429,
        'Too many signup attempts. Please wait a minute and try again.',
        'RATE_LIMITED',
        rateLimitHeaders(limit),
      )
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    const supabase = await createServerSupabaseClient()

    let createdUser: { id: string; email?: string | null } | null = null

    if (serviceRoleKey && supabaseUrl) {
      // Create and immediately confirm the account via Admin API so users skip email confirmation
      const adminSupabase = createServiceRoleClient()
      const { data, error } = await adminSupabase.auth.admin.createUser({
        email: body.email,
        password: body.password,
        email_confirm: true,
        user_metadata: { name: body.name },
      })

      if (error || !data.user) {
        return jsonError(400, error?.message || 'Could not create your account.', 'SIGNUP_FAILED')
      }

      createdUser = data.user

      // Sign in immediately to attach SSR session cookies
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: body.email,
        password: body.password,
      })

      if (signInError) {
        return jsonError(
          500,
          'Account created, but automatic sign-in failed. Please sign in manually.',
          'AUTO_SIGNIN_FAILED',
        )
      }
    } else {
      // Fallback when service role key is unavailable (requires email confirmation disabled in Supabase Auth)
      const { data, error } = await supabase.auth.signUp({
        email: body.email,
        password: body.password,
        options: {
          data: { name: body.name },
        },
      })

      if (error || !data.user) {
        return jsonError(400, error?.message || 'Could not create your account.', 'SIGNUP_FAILED')
      }

      createdUser = data.user

      if (!data.session) {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: body.email,
          password: body.password,
        })
        if (signInError) {
          return jsonError(
            500,
            'Account created, but automatic sign-in requires SUPABASE_SERVICE_ROLE_KEY or disabling email confirmation in Supabase.',
            'AUTO_SIGNIN_FAILED',
          )
        }
      }
    }

    // Ensure profile row exists (reconciles ADMIN_EMAILS alongside the DB trigger)
    let profile = null
    if (createdUser) {
      try {
        profile = await ensureProfileForAuthUser({
          id: createdUser.id,
          email: createdUser.email ?? body.email,
          user_metadata: { name: body.name },
        })
      } catch (profileErr) {
        console.warn('[auth:signup] Profile upsert deferred:', profileErr)
      }
    }

    return NextResponse.json(
      {
        user: profile
          ? { id: profile.id, email: profile.email, name: profile.name, role: profile.role }
          : createdUser
            ? {
                id: createdUser.id,
                email: createdUser.email ?? body.email,
                name: body.name,
                role: 'customer',
              }
            : null,
        needsEmailConfirmation: false,
        message: 'Account created successfully.',
      },
      { status: 201 },
    )
  } catch (err) {
    return handleRouteError(err, 'auth/signup')
  }
}
