import { describe, expect, it } from 'vitest'
import { compareVersions, matchVersions } from './version'

describe('compareVersions', () => {
  it('compares each part as a number', () => {
    expect(compareVersions('1.1.0', '1.0.9')).toBe(1)
    expect(compareVersions('1.0.10', '1.0.9')).toBe(1)
    expect(compareVersions('1.0', '1.0.0')).toBe(0)
    expect(compareVersions('0.9.9', '1.0.0')).toBe(-1)
  })
})

describe('matchVersions', () => {
  const server = { version: '1.1.0', apis: ['v1'], commit: 'aaaaaaa' }
  const commit = 'aaaaaaa'
  it('says whether this build is current, behind or ahead of the server', () => {
    expect(matchVersions({ version: '1.1.0', api: 'v1', commit }, server)).toBe('same')
    expect(matchVersions({ version: '1.0.2', api: 'v1', commit }, server)).toBe('update')
    expect(matchVersions({ version: '1.2.0', api: 'v1', commit }, server)).toBe('ahead')
  })
  it('finds a new deploy by its commit when the version stayed the same', () => {
    const build = { version: '1.1.0', api: 'v1' }
    expect(matchVersions({ ...build, commit: 'bbbbbbb' }, server)).toBe('update')
    // Not knowing either commit is no reason to announce anything.
    expect(matchVersions({ ...build, commit: null }, server)).toBe('same')
    expect(matchVersions({ ...build, commit }, { ...server, commit: null })).toBe('same')
  })
  it('flags a build whose API the server no longer serves', () => {
    expect(matchVersions({ version: '0.9.0', api: 'v0', commit }, server)).toBe('unsupported')
  })
})
