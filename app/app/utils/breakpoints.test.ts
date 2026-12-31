import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BELOW_SHELL_QUERY, SHELL_BREAKPOINT_REM } from './breakpoints'

const css = readFileSync(fileURLToPath(new URL('../assets/css/main.css', import.meta.url)), 'utf8')

describe('shell breakpoint', () => {
  it('matches the --breakpoint-shell token in main.css', () => {
    const token = css.match(/--breakpoint-shell:\s*([\d.]+)rem;/)?.[1]
    expect(Number(token)).toBe(SHELL_BREAKPOINT_REM)
  })

  it('asks for the widths under the token', () => {
    expect(BELOW_SHELL_QUERY).toBe(`(width < ${SHELL_BREAKPOINT_REM}rem)`)
  })
})
