'use client'

import { FormEvent, Suspense, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Check, Loader2 } from 'lucide-react'
import { AuthEditorialShell } from '@/components/auth/AuthEditorialShell'

function safeNext(next: string | null): string {
  if (!next) return '/'
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/'
  return next
}

function LoginFormInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextPath = safeNext(searchParams.get('next'))
  const urlError = searchParams.get('error')
  const isConfirmed = searchParams.get('confirmed') === '1'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [isPending, startTransition] = useTransition()
  const isLoading = submitting || isPending
  const [error, setError] = useState(
    urlError === 'confirmation_failed'
      ? 'Your confirmation or reset link has expired. Please try again.'
      : '',
  )

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isLoading) return
    setError('')
    setSubmitting(true)

    try {
      const res = await fetch('/api/auth/signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) {
        setError(data.error || 'Could not sign in. Please check your credentials.')
        setSubmitting(false)
        return
      }
      startTransition(() => {
        router.push(nextPath)
        router.refresh()
      })
    } catch {
      setError('Network error while signing in. Please try again.')
      setSubmitting(false)
    }
  }

  return (
    <form className="flex flex-col" onSubmit={onSubmit}>
      <p className="page-kicker">Welcome back</p>
      <h2>Sign in</h2>

      {isConfirmed && !error ? (
        <div
          role="status"
          className="mb-6 flex items-start gap-3 rounded-lg border border-emerald-400/30 border-l-4 border-l-emerald-400 bg-emerald-500/12 px-4 py-3 text-sm text-[#f8fafc]"
        >
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-[#01121a]">
            <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />
          </span>
          <span>Your email is confirmed. Sign in with your credentials below.</span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-6 rounded-lg border-l-4 border-[#ff660c] bg-[#ff660c]/15 px-4 py-3 text-sm text-[#f8fafc]"
        >
          {error}
        </div>
      ) : null}

      <label>
        <span>Email</span>
        <input
          name="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
        />
      </label>

      <label>
        <span>Password</span>
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
        />
      </label>

      <button
        className="primary-action flex items-center justify-center gap-2 active:scale-[0.99] transition-transform disabled:opacity-60 disabled:cursor-not-allowed"
        type="submit"
        disabled={isLoading}
        aria-busy={isLoading}
      >
        {isLoading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin text-[#01121a]" aria-hidden="true" />
            <span>Signing in…</span>
          </>
        ) : (
          <span>Sign in</span>
        )}
      </button>

      <div className="mt-6 flex flex-col gap-3 text-xs text-slate-400">
        <Link className="underline underline-offset-4 transition-colors hover:text-[#ff660c]" href="/forgot-password">
          Forgot your password?
        </Link>
        <Link
          className="underline underline-offset-4 transition-colors hover:text-[#ff660c]"
          href={nextPath !== '/' ? `/signup?next=${encodeURIComponent(nextPath)}` : '/signup'}
        >
          New to Maison Kriss? Create an account
        </Link>
      </div>
    </form>
  )
}

export default function LoginPage() {
  return (
    <AuthEditorialShell
      kicker="Members / 001"
      headline="Wear it your way."
      subcopy="Private access to the Maison Kriss archive. Sign in to inspect editorial lookbooks, manage your fit, and reserve numbered drops."
    >
      <Suspense fallback={<p className="text-sm text-slate-400">Loading sign-in…</p>}>
        <LoginFormInner />
      </Suspense>
    </AuthEditorialShell>
  )
}
