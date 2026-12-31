import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { epicGame, epicPath, microsoftPath, scanEpic } from '../src/main/storeGames.ts'

test('Epic imports installed base games only and deduplicates manifests', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hashi-epic-'))
  try {
    const game = { AppName: 'AppOne', DisplayName: 'Example', InstallLocation: dir, LaunchExecutable: 'sample.exe',
      CatalogNamespace: 'publisher', CatalogItemId: '123' }
    await writeFile(join(dir, 'sample.exe'), '')
    await writeFile(join(dir, 'invalid.item'), '{')
    for (const [i, data] of [{}, {}, { AppName: 'DLC', MainGameAppName: 'AppOne' },
      { AppName: 'Missing', LaunchExecutable: 'missing.exe' }, { AppName: 'Partial', bIsIncompleteInstall: true }].entries()) {
      await writeFile(join(dir, i + '.item'), '\uFEFF' + JSON.stringify({ ...game, ...data }))
    }
    const results = await scanEpic(dir)
    assert.deepEqual(results, [epicGame(game)])
    assert.equal(results[0].exePath, 'com.epicgames.launcher://apps/publisher%3A123%3AAppOne?action=launch&silent=true')
    assert.match(results[0].exePath, epicPath)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

test('Store launch paths use the expected Windows formats', () => {
  assert.match('shell:AppsFolder\\Example.Game_a1b2c3!Game', microsoftPath)
  assert.doesNotMatch('shell:AppsFolder\\Example.Game_a1b2c3!Game /extra', microsoftPath)
  assert.doesNotMatch('com.epicgames.launcher://apps/demo?action=install', epicPath)
})
