import { describe, expect, it } from 'vitest'
import { isAllowedContentQuery, isContentQueryPath, MAX_CONTENT_QUERY_LENGTH } from './contentQueryGuard'

const first = (path: string) =>
  `SELECT * FROM _content_wiki WHERE ("path" = '${path.replace(/'/g, "''")}') ORDER BY stem ASC LIMIT 1`

describe('isAllowedContentQuery', () => {
  it('allows the path lookup the site makes', () => {
    expect(isAllowedContentQuery(first('/wiki/home'))).toBe(true)
    expect(isAllowedContentQuery(first("/wiki/people/bob-o'neill"))).toBe(true)
  })

  it('keeps a quote inside the path from closing the string', () => {
    // The builder doubles quotes; a lone quote means someone hand-wrote the SQL.
    expect(isAllowedContentQuery(`SELECT * FROM _content_wiki WHERE ("path" = 'x' OR randomblob(9e9) ') ORDER BY stem ASC LIMIT 1`)).toBe(false)
  })

  it.each([
    `SELECT "path" FROM _content_wiki WHERE (length(hex(randomblob(200000000))) > 0) ORDER BY "stem" ASC LIMIT 1`,
    `SELECT * FROM _content_wiki ORDER BY stem ASC`,
    `SELECT * FROM _content_wiki WHERE ("path" = '/wiki/home') ORDER BY stem ASC LIMIT 1000000`,
    `SELECT * FROM _content_wiki WHERE ("path" = '/wiki/home') ORDER BY stem ASC LIMIT 1 OFFSET 5`,
    `SELECT * FROM _content_info WHERE ("path" = '/wiki/home') ORDER BY stem ASC LIMIT 1`,
    `SELECT * FROM _content_wiki WHERE ("path" = '/wiki/home') ORDER BY stem ASC LIMIT 1; DROP TABLE _content_wiki`,
    `select * from _content_wiki where ("path" = '/wiki/home') order by stem asc limit 1`,
  ])('refuses %s', (sql) => {
    expect(isAllowedContentQuery(sql)).toBe(false)
  })

  it('refuses non-strings and oversized queries', () => {
    expect(isAllowedContentQuery(undefined)).toBe(false)
    expect(isAllowedContentQuery({ sql: 'x' })).toBe(false)
    expect(isAllowedContentQuery(first(`/wiki/${'a'.repeat(MAX_CONTENT_QUERY_LENGTH)}`))).toBe(false)
  })
})

describe('isContentQueryPath', () => {
  it.each([
    '/__nuxt_content/wiki/query',
    '/__nuxt_content/wiki/query?v=abc',
    '/__NUXT_CONTENT/wiki/query',
    '//__nuxt_content/wiki/query',
    '/%5F%5Fnuxt_content/wiki/query',
    '/__nuxt_content%2Fwiki%2Fquery',
  ])('matches %s', (path) => {
    expect(isContentQueryPath(path)).toBe(true)
  })

  it.each(['/api/tree', '/wiki/__nuxt_content', '/__nuxt_contentx/wiki/query'])('ignores %s', (path) => {
    expect(isContentQueryPath(path)).toBe(false)
  })
})
