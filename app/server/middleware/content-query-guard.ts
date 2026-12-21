import { isAllowedContentQuery, isContentQueryPath, MAX_CONTENT_QUERY_LENGTH } from '../utils/contentQueryGuard'

/**
 * Refuse any SQL on @nuxt/content's query endpoint except the one shape the
 * site sends. See ../utils/contentQueryGuard.ts for why.
 */
export default defineEventHandler(async (event) => {
  if (event.method !== 'POST' || !isContentQueryPath(event.path)) return

  const declared = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (declared > MAX_CONTENT_QUERY_LENGTH * 2) {
    throw createError({ statusCode: 413, statusMessage: 'Query too large' })
  }

  // h3 caches the parsed body, so the content handler reads the same object.
  const body = await readBody<{ sql?: unknown } | undefined>(event).catch(() => undefined)
  if (!isAllowedContentQuery(body?.sql)) {
    throw createError({ statusCode: 400, statusMessage: 'Query not allowed' })
  }
})
