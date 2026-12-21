/**
 * The one shape of SQL this site sends to @nuxt/content's public query
 * endpoint (`POST /__nuxt_content/<collection>/query`):
 * `queryCollection('wiki').path(p).first()`.
 *
 * That endpoint takes raw SQL from the request body, and @nuxt/content's own
 * check lets any SQLite function through in the WHERE clause, so one request
 * such as `WHERE (length(hex(randomblob(200000000))) > 0)` pins the server's
 * CPU for minutes (GHSA-xxrh-5hgg-gj4h, confirmed against this site's build on
 * 2026-12-20). Allow only the query the site actually makes, whatever version
 * of @nuxt/content is installed. See docs/security/security-standard.md §3.
 *
 * Adding a new kind of content query (`.all()`, `.where()`, `.order()`…)
 * means adding its exact shape here, with a test, or it will be refused.
 */

/** Longest SQL accepted. The longest note path is well under 400 characters. */
export const MAX_CONTENT_QUERY_LENGTH = 2048

const ALLOWED_QUERIES: readonly RegExp[] = [
  // queryCollection('wiki').path(p).first()
  /^SELECT \* FROM _content_wiki WHERE \("path" = '(?:[^']|'')*'\) ORDER BY stem ASC LIMIT 1$/,
]

export function isAllowedContentQuery(sql: unknown): boolean {
  if (typeof sql !== 'string' || sql.length > MAX_CONTENT_QUERY_LENGTH) return false
  return ALLOWED_QUERIES.some(pattern => pattern.test(sql))
}

/**
 * True for any request under @nuxt/content's routes. Matched loosely (any
 * case, encoded or doubled slashes) so a variant spelling of the path can't
 * reach the handler around the guard; the only POST route there is `query`.
 */
export function isContentQueryPath(path: string): boolean {
  let decoded = path
  try {
    decoded = decodeURIComponent(path)
  }
  catch {
    // Malformed escapes: judge the raw path.
  }
  return /^\/+__nuxt_content(?:[/?#\\]|$)/i.test(decoded.replace(/\\/g, '/'))
}
