import 'server-only'
import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

export interface RateLimitResult {
  allowed: boolean
  limit: number
  remaining: number
  resetAt: number
  retryAfterSeconds: number
}

interface MemoryBucket {
  count: number
  resetAt: number
}

const MAX_MEMORY_BUCKETS = 2000

const globalForRateLimit = globalThis as unknown as {
  rateLimitBuckets?: Map<string, MemoryBucket>
  upstashRedis?: Redis | null
  upstashLimiters?: Map<string, Ratelimit>
  upstashEphemeralCache?: Map<string, number>
  rateLimitMemoryWarned?: boolean
}

const memoryBuckets =
  globalForRateLimit.rateLimitBuckets ?? new Map<string, MemoryBucket>()
if (!globalForRateLimit.rateLimitBuckets) {
  globalForRateLimit.rateLimitBuckets = memoryBuckets
}

const limiters =
  globalForRateLimit.upstashLimiters ?? new Map<string, Ratelimit>()
if (!globalForRateLimit.upstashLimiters) {
  globalForRateLimit.upstashLimiters = limiters
}

const ephemeralCache =
  globalForRateLimit.upstashEphemeralCache ?? new Map<string, number>()
if (!globalForRateLimit.upstashEphemeralCache) {
  globalForRateLimit.upstashEphemeralCache = ephemeralCache
}

function getUpstashCredentials(): { url: string; token: string } | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL
  )?.trim()
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN
  )?.trim()

  if (!url || !token) {
    return null
  }

  return { url, token }
}

export function getRateLimitBackend(): 'upstash' | 'memory' {
  return getUpstashCredentials() ? 'upstash' : 'memory'
}

export function getUpstashRedis(): Redis | null {
  if (globalForRateLimit.upstashRedis !== undefined) {
    return globalForRateLimit.upstashRedis
  }

  const credentials = getUpstashCredentials()
  if (!credentials) {
    return null
  }

  const client = new Redis(credentials)
  globalForRateLimit.upstashRedis = client
  return client
}

function getUpstashLimiter(limit: number, windowSeconds: number): Ratelimit | null {
  const redis = getUpstashRedis()
  if (!redis) return null

  const cacheKey = `${limit}:${windowSeconds}`
  const existing = limiters.get(cacheKey)
  if (existing) return existing

  const limiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, `${windowSeconds} s`),
    prefix: 'mk:rl',
    ephemeralCache,
    analytics: false,
  })
  limiters.set(cacheKey, limiter)
  return limiter
}

function computeRetryAfter(resetAt: number): number {
  return Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))
}

function pruneMemoryBuckets(now: number): void {
  if (memoryBuckets.size < MAX_MEMORY_BUCKETS) return

  for (const [k, v] of memoryBuckets) {
    if (v.resetAt <= now) {
      memoryBuckets.delete(k)
    }
  }

  if (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    const overflow = memoryBuckets.size - MAX_MEMORY_BUCKETS + 1
    let evicted = 0
    for (const k of memoryBuckets.keys()) {
      memoryBuckets.delete(k)
      evicted += 1
      if (evicted >= overflow) break
    }
  }
}

/**
 * Distributed sliding-window rate limiter backed by Upstash Redis (@upstash/ratelimit).
 * Falls back to a best-effort process-local Map when Redis credentials are not configured
 * or if Redis is temporarily unreachable.
 */
export async function checkRateLimit(
  key: string,
  limit = 5,
  windowSeconds = 60,
): Promise<RateLimitResult> {
  const limiter = getUpstashLimiter(limit, windowSeconds)

  if (limiter) {
    try {
      const result = await limiter.limit(key)
      const resetAt = result.reset
      return {
        allowed: result.success,
        limit: result.limit,
        remaining: Math.max(result.remaining, 0),
        resetAt,
        retryAfterSeconds: computeRetryAfter(resetAt),
      }
    } catch (err) {
      console.warn(
        '[rate-limit] Upstash Redis unavailable, falling back to in-memory limiter:',
        err,
      )
    }
  } else if (
    process.env.NODE_ENV === 'production' &&
    !globalForRateLimit.rateLimitMemoryWarned
  ) {
    globalForRateLimit.rateLimitMemoryWarned = true
    console.warn(
      '[rate-limit] Upstash Redis credentials are not configured in production; falling back to per-instance in-memory rate limiting. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for multi-instance production deployments.',
    )
  }

  // Best-effort in-memory fallback (per serverless instance)
  const now = Date.now()
  const existing = memoryBuckets.get(key)
  if (!existing || existing.resetAt <= now) {
    if (existing) {
      memoryBuckets.delete(key)
    }
    pruneMemoryBuckets(now)
    const resetAt = now + windowSeconds * 1000
    memoryBuckets.set(key, { count: 1, resetAt })
    return {
      allowed: true,
      limit,
      remaining: Math.max(limit - 1, 0),
      resetAt,
      retryAfterSeconds: computeRetryAfter(resetAt),
    }
  }

  existing.count += 1
  return {
    allowed: existing.count <= limit,
    limit,
    remaining: Math.max(limit - existing.count, 0),
    resetAt: existing.resetAt,
    retryAfterSeconds: computeRetryAfter(existing.resetAt),
  }
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
    'Retry-After': String(result.retryAfterSeconds),
  }
}

export function extractClientIp(headers: Headers): string {
  const vercelForwarded = headers.get('x-vercel-forwarded-for')
  if (vercelForwarded) {
    const first = vercelForwarded.split(',')[0]?.trim()
    if (first) return first
  }
  const realIp = headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return 'unknown'
}
