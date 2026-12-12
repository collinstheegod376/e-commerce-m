import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

function parsePositiveIntString(
  value: string | undefined,
  fallback: string,
): string {
  if (!value) return fallback
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return fallback
  const parsed = Number.parseInt(trimmed, 10)
  return Number.isSafeInteger(parsed) && parsed > 0 ? String(parsed) : fallback
}

export function normalizeDatabaseUrl(
  rawUrl: string | undefined,
  connectionLimitOverride?: string,
): string | undefined {
  if (!rawUrl || !rawUrl.trim()) {
    return undefined
  }

  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return rawUrl
  }

  const isTransactionPooler =
    url.searchParams.get('pgbouncer') === 'true' || url.port === '6543'

  if (
    isTransactionPooler &&
    !url.searchParams.get('connection_limit')?.trim()
  ) {
    const limit = parsePositiveIntString(
      connectionLimitOverride ?? process.env.PRISMA_CONNECTION_LIMIT,
      '1',
    )
    url.searchParams.set('connection_limit', limit)
  }

  return url.toString()
}

const normalizedUrl = normalizeDatabaseUrl(process.env.DATABASE_URL)

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: normalizedUrl ? { db: { url: normalizedUrl } } : undefined,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  })

globalForPrisma.prisma = prisma
