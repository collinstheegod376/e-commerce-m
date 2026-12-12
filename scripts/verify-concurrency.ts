import assert from 'node:assert/strict'
import Module from 'node:module'
import path from 'node:path'
import { performance } from 'node:perf_hooks'

/**
 * Shim `server-only` to resolve to its bundled `empty.js` so server modules
 * can be imported and verified under `tsx` outside the Next.js server runtime.
 */
interface NodeModuleWithResolve {
  _resolveFilename: (
    request: string,
    parent: NodeModule | undefined,
    isMain: boolean,
    options?: unknown,
  ) => string
}

const nodeModule = Module as unknown as NodeModuleWithResolve
const originalResolveFilename = nodeModule._resolveFilename

nodeModule._resolveFilename = function resolveFilenameWithServerOnlyShim(
  request: string,
  parent: NodeModule | undefined,
  isMain: boolean,
  options?: unknown,
): string {
  if (request === 'server-only') {
    const resolved = originalResolveFilename.call(this, request, parent, isMain, options)
    return path.join(path.dirname(resolved), 'empty.js')
  }
  return originalResolveFilename.call(this, request, parent, isMain, options)
}

interface CliOptions {
  url: string | null
  path: string
  concurrency: number
  requests: number
}

function parsePositiveInt(raw: string, flagName: string): number {
  const parsed = Number.parseInt(raw, 10)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid ${flagName}: "${raw}". Expected a positive integer.`)
  }
  return parsed
}

function parseCliArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    url: null,
    path: '/story',
    concurrency: 20,
    requests: 100,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg || arg === '--') continue

    const readValue = (flag: string): string => {
      const eqIndex = arg.indexOf('=')
      if (eqIndex !== -1) {
        return arg.slice(eqIndex + 1)
      }
      const next = argv[i + 1]
      if (!next || next.startsWith('--')) {
        throw new Error(`Missing value for ${flag}`)
      }
      i += 1
      return next
    }

    if (arg === '--url' || arg.startsWith('--url=')) {
      options.url = readValue('--url').trim() || null
    } else if (arg === '--path' || arg.startsWith('--path=')) {
      const p = readValue('--path').trim()
      options.path = p.startsWith('/') ? p : `/${p}`
    } else if (arg === '--concurrency' || arg.startsWith('--concurrency=')) {
      options.concurrency = parsePositiveInt(readValue('--concurrency'), '--concurrency')
    } else if (arg === '--requests' || arg.startsWith('--requests=')) {
      options.requests = parsePositiveInt(readValue('--requests'), '--requests')
    }
  }

  return options
}

function percentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0
  const index = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedValues.length) - 1),
  )
  return sortedValues[index] ?? 0
}

async function runTest(name: string, fn: () => void | Promise<void>): Promise<void> {
  const start = performance.now()
  await fn()
  const elapsed = (performance.now() - start).toFixed(1)
  console.log(`  PASS  ${name} (${elapsed}ms)`)
}

async function runUnitAndConcurrencyTests(): Promise<void> {
  const prismaMod = await import('@/lib/prisma')
  const rateLimitMod = await import('@/lib/rate-limit')
  const middlewareMod = await import('@/middleware')
  const catalogCacheMod = await import('@/lib/catalog-cache')
  const cartMod = await import('@/lib/cart')

  console.log('\n[1/4] Prisma Pooler Normalization (lib/prisma.ts)')

  await runTest('appends connection_limit=1 when pgbouncer=true is present', () => {
    const prevLimit = process.env.PRISMA_CONNECTION_LIMIT
    delete process.env.PRISMA_CONNECTION_LIMIT
    try {
      const normalized = prismaMod.normalizeDatabaseUrl(
        'postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?pgbouncer=true',
      )
      assert.ok(normalized, 'expected normalized URL')
      const parsed = new URL(normalized)
      assert.equal(parsed.searchParams.get('pgbouncer'), 'true')
      assert.equal(parsed.searchParams.get('connection_limit'), '1')
    } finally {
      if (prevLimit !== undefined) process.env.PRISMA_CONNECTION_LIMIT = prevLimit
    }
  })

  await runTest('appends connection_limit=1 when port 6543 is present', () => {
    const prevLimit = process.env.PRISMA_CONNECTION_LIMIT
    delete process.env.PRISMA_CONNECTION_LIMIT
    try {
      const normalized = prismaMod.normalizeDatabaseUrl(
        'postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres',
      )
      assert.ok(normalized, 'expected normalized URL')
      const parsed = new URL(normalized)
      assert.equal(parsed.port, '6543')
      assert.equal(parsed.searchParams.get('connection_limit'), '1')
    } finally {
      if (prevLimit !== undefined) process.env.PRISMA_CONNECTION_LIMIT = prevLimit
    }
  })

  await runTest('preserves explicit connection_limit=5 if already set', () => {
    const normalized = prismaMod.normalizeDatabaseUrl(
      'postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5',
    )
    assert.ok(normalized, 'expected normalized URL')
    const parsed = new URL(normalized)
    assert.equal(parsed.searchParams.get('connection_limit'), '5')
  })

  await runTest('leaves direct port 5432 URLs untouched', () => {
    const directUrl = 'postgresql://user:pass@db.example.supabase.co:5432/postgres?sslmode=require'
    const normalized = prismaMod.normalizeDatabaseUrl(directUrl)
    assert.equal(normalized, directUrl)
    assert.equal(new URL(normalized!).searchParams.get('connection_limit'), null)
  })

  await runTest('respects connectionLimitOverride parameter', () => {
    const normalized = prismaMod.normalizeDatabaseUrl(
      'postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      '4',
    )
    assert.ok(normalized, 'expected normalized URL')
    const parsed = new URL(normalized)
    assert.equal(parsed.searchParams.get('connection_limit'), '4')
  })

  console.log('\n[2/4] Rate Limiter Concurrency (lib/rate-limit.ts)')

  await runTest('getRateLimitBackend() returns upstash or memory', () => {
    const backend = rateLimitMod.getRateLimitBackend()
    assert.ok(
      backend === 'upstash' || backend === 'memory',
      `Unexpected backend value: ${String(backend)}`,
    )
  })

  await runTest('100 concurrent calls allow exactly 10 and reject 90 with valid headers', async () => {
    const savedEnv = {
      UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
      UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
      KV_REST_API_URL: process.env.KV_REST_API_URL,
      KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN,
    }
    const globalRateLimit = globalThis as unknown as {
      upstashRedis?: unknown
      rateLimitBuckets?: Map<string, unknown>
    }
    const savedRedis = globalRateLimit.upstashRedis

    delete process.env.UPSTASH_REDIS_REST_URL
    delete process.env.UPSTASH_REDIS_REST_TOKEN
    delete process.env.KV_REST_API_URL
    delete process.env.KV_REST_API_TOKEN
    globalRateLimit.upstashRedis = undefined
    globalRateLimit.rateLimitBuckets?.delete('test:burst')

    try {
      assert.equal(rateLimitMod.getRateLimitBackend(), 'memory')

      const results = await Promise.all(
        Array.from({ length: 100 }, () => rateLimitMod.checkRateLimit('test:burst', 10, 60)),
      )

      const allowed = results.filter((r) => r.allowed)
      const rejected = results.filter((r) => !r.allowed)

      assert.equal(results.length, 100)
      assert.equal(allowed.length, 10, `expected 10 allowed, got ${allowed.length}`)
      assert.equal(rejected.length, 90, `expected 90 rejected, got ${rejected.length}`)

      for (const result of results) {
        const headers = rateLimitMod.rateLimitHeaders(result)
        assert.equal(headers['X-RateLimit-Limit'], '10')
        assert.match(headers['X-RateLimit-Remaining'] ?? '', /^\d+$/)
        const remaining = Number.parseInt(headers['X-RateLimit-Remaining']!, 10)
        assert.ok(remaining >= 0 && remaining <= 9, `invalid remaining header: ${remaining}`)
        assert.match(headers['X-RateLimit-Reset'] ?? '', /^\d+$/)
        assert.ok(Number.parseInt(headers['X-RateLimit-Reset']!, 10) > 0)
        assert.match(headers['Retry-After'] ?? '', /^\d+$/)
        assert.ok(Number.parseInt(headers['Retry-After']!, 10) >= 1)
      }
    } finally {
      globalRateLimit.rateLimitBuckets?.delete('test:burst')
      globalRateLimit.upstashRedis = savedRedis
      for (const [key, value] of Object.entries(savedEnv)) {
        if (value === undefined) {
          delete process.env[key]
        } else {
          process.env[key] = value
        }
      }
    }
  })

  console.log('\n[3/4] Middleware Fast-Path (middleware.ts)')

  const fastPathCases: Array<[string, boolean, boolean]> = [
    ['/api/paystack/webhook', true, true],
    ['/story', false, true],
    ['/story', true, false],
    ['/', false, false],
    ['/products/tank', false, false],
    ['/api/cart', false, false],
  ]

  for (const [pathname, hasAuthCookie, expected] of fastPathCases) {
    await runTest(
      `shouldSkipAuthLookup('${pathname}', ${String(hasAuthCookie)}) === ${String(expected)}`,
      () => {
        assert.equal(middlewareMod.shouldSkipAuthLookup(pathname, hasAuthCookie), expected)
      },
    )
  }

  console.log('\n[4/4] Catalog Cache & Cart Count Contracts')

  await runTest('lib/catalog-cache.ts exports contract & revalidateCatalog() does not throw', () => {
    assert.equal(typeof catalogCacheMod.CATALOG_CACHE_TAG, 'string')
    assert.ok(catalogCacheMod.CATALOG_CACHE_TAG.length > 0)
    assert.equal(typeof catalogCacheMod.getCachedActiveProducts, 'function')
    assert.equal(typeof catalogCacheMod.getCachedProductBySlug, 'function')
    assert.equal(typeof catalogCacheMod.revalidateCatalog, 'function')

    assert.doesNotThrow(() => catalogCacheMod.revalidateCatalog())
    assert.doesNotThrow(() => catalogCacheMod.revalidateCatalog('verification-slug'))
  })

  await runTest('lib/cart.ts exports getCartCount and getCartResponse', () => {
    assert.equal(typeof cartMod.getCartCount, 'function')
    assert.equal(typeof cartMod.getCartResponse, 'function')
  })

  await prismaMod.prisma.$disconnect().catch(() => {
    // No active DB connection in unit test mode
  })
}

async function runHttpLoadTest(options: CliOptions): Promise<void> {
  if (!options.url) return

  const targetUrl = new URL(options.path, options.url).toString()
  const workerCount = Math.min(options.concurrency, options.requests)

  console.log(
    `\n[HTTP Load Test] GET ${targetUrl} (requests=${options.requests}, concurrency=${workerCount})`,
  )

  const latenciesMs: number[] = []
  const statusCounts = new Map<string, number>()
  let nextIndex = 0
  let errorCount = 0

  const suiteStart = performance.now()

  const worker = async (): Promise<void> => {
    while (true) {
      const current = nextIndex
      nextIndex += 1
      if (current >= options.requests) return

      const reqStart = performance.now()
      try {
        const res = await fetch(targetUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: { 'cache-control': 'no-cache' },
        })
        await res.arrayBuffer()
        const duration = performance.now() - reqStart
        latenciesMs.push(duration)

        const key = String(res.status)
        statusCounts.set(key, (statusCounts.get(key) ?? 0) + 1)
        if (res.status >= 500) {
          errorCount += 1
        }
      } catch {
        const duration = performance.now() - reqStart
        latenciesMs.push(duration)
        statusCounts.set('NETWORK_ERROR', (statusCounts.get('NETWORK_ERROR') ?? 0) + 1)
        errorCount += 1
      }
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()))

  const totalMs = performance.now() - suiteStart
  const rps = totalMs > 0 ? (options.requests / (totalMs / 1000)).toFixed(1) : '0.0'

  latenciesMs.sort((a, b) => a - b)
  const p50 = percentile(latenciesMs, 50).toFixed(1)
  const p95 = percentile(latenciesMs, 95).toFixed(1)
  const p99 = percentile(latenciesMs, 99).toFixed(1)
  const min = (latenciesMs[0] ?? 0).toFixed(1)
  const max = (latenciesMs[latenciesMs.length - 1] ?? 0).toFixed(1)

  const statusSummary = [...statusCounts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, count]) => `${code}=${count}`)
    .join(', ')

  console.log(`  Total time:   ${totalMs.toFixed(1)}ms`)
  console.log(`  Throughput:   ${rps} req/s`)
  console.log(`  Status codes: ${statusSummary}`)
  console.log(`  Latency (ms): min=${min} p50=${p50} p95=${p95} p99=${p99} max=${max}`)

  assert.equal(errorCount, 0, `HTTP load test encountered ${errorCount} network/5xx error(s)`)
}

async function main(): Promise<void> {
  const options = parseCliArgs(process.argv.slice(2))
  console.log('=== Concurrency & Optimization Verification Suite ===')

  await runUnitAndConcurrencyTests()

  if (options.url) {
    await runHttpLoadTest(options)
  }

  console.log('\nAll concurrency verification checks passed.')
}

main().catch((err) => {
  console.error('\nVerification suite failed:')
  console.error(err)
  process.exit(1)
})
