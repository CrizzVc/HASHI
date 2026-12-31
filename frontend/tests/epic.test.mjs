import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mergeEpic, parseCatalog, epicAppName } from '../src/main/epicCatalog.ts'
import { epicInventory, epicPath, epicGame } from '../src/main/storeGames.ts'

const options = {
  detectLocal: true,
  importInstalled: true,
  importUninstalled: true,
  updateMetadata: true,
  autoSync: false
}
const item = {
  asset: { namespace: 'example', catalogItemId: '123', appName: 'Example' },
  catalog: {
    title: 'Example',
    categories: [{ path: 'applications' }],
    description: 'Text',
    cover: 'https://example.com/art.png'
  }
}
const library = parseCatalog([item])
const local = {
  ...library[0],
  isInstalled: true,
  executable: 'D:\\Games\\Example.exe',
  exePath: 'com.epicgames.launcher://apps/example%3A123%3AExample?action=launch&silent=true'
}

test('Catalog ignores duplicates and excludes plugins, private, tools, DLC and non-app assets', () => {
  const child = { ...item, catalog: { ...item.catalog, mainGameItem: { id: 'parent' } } }
  const ignored = ['plugins', 'plugins/engine', 'digitalextras', 'tools', 'addons'].map((path) => ({
    ...item,
    catalog: { ...item.catalog, categories: [...item.catalog.categories, { path }] }
  }))
  assert.deepEqual(parseCatalog([item, item]), library)
  assert.deepEqual(
    parseCatalog([
      ...ignored,
      child,
      { ...item, asset: { ...item.asset, sandboxType: 'PRIVATE' } },
      { ...item, catalog: { ...item.catalog, categories: [] } }
    ]),
    []
  )
  assert.throws(() => parseCatalog([{ asset: item.asset }]), /EPIC_CATALOG/)
  assert.throws(() => parseCatalog({}), /EPIC_CATALOG/)
  assert.equal(
    epicGame({ AppName: 'UE_5', DisplayName: 'Engine', LaunchExecutable: 'UE.exe' }),
    null
  )
})

test('Offline catalog to installed to uninstalled, no loss after incomplete response', () => {
  const offline = mergeEpic([], [], library, new Set(), options)
  assert.equal(offline.games[0].isInstalled, false)
  assert.equal(offline.games[0].exePath, '')
  const installed = mergeEpic(offline.games, [local], library, new Set(), options)
  assert.equal(installed.games.length, 1)
  assert.match(installed.games[0].exePath, epicPath)
  assert.equal(epicAppName(installed.games[0].exePath), 'Example')
  assert.equal(installed.games[0].isInstalled, true)
  const repeated = mergeEpic(installed.games, [local], library, new Set(), options)
  assert.equal(repeated.report.updated + repeated.report.imported, 0)
  assert.deepEqual(mergeEpic(installed.games, [], [], new Set(), options).games, installed.games)
  const removed = mergeEpic(installed.games, [], [], new Set(['Example']), options)
  assert.equal(removed.games.length, 1)
  assert.equal(removed.games[0].isInstalled, false)
  assert.equal(
    mergeEpic([], [], library, new Set(), { ...options, importUninstalled: false }).games.length,
    0
  )
})

test('Manual executable association preserves edits and other platforms', () => {
  const manual = {
    id: 'manual',
    name: 'My title',
    exePath: local.executable.toLowerCase(),
    playtimeMinutes: 900,
    favorites: true,
    gridImageUrl: 'custom',
    categories: ['A']
  }
  const other = [
    { ...manual, id: 'xbox-a' },
    { ...manual, id: 'steam-42', isSteam: true }
  ]
  const result = mergeEpic([manual, ...other], [local], library, new Set(), options)
  assert.equal(result.games.length, 3)
  assert.deepEqual(result.games.slice(1), other)
  for (const [key, value] of Object.entries(manual)) assert.deepEqual(result.games[0][key], value)
  assert.equal(result.games[0].source, 'epic')
  assert.equal(mergeEpic(result.games, [local], library, new Set(), options).report.updated, 0)
})

test('LauncherInstalled.dat resolves moved installations, malformed scans are incomplete', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hashi-scanner-'))
  try {
    const dat = join(dir, 'LauncherInstalled.dat')
    const manifest = join(dir, 'game.item')
    await writeFile(
      dat,
      JSON.stringify({ InstallationList: [{ AppName: 'Example', InstallLocation: dir }] })
    )
    await writeFile(
      manifest,
      JSON.stringify({
        AppName: 'Example',
        DisplayName: 'Title',
        LaunchExecutable: 'game.exe',
        InstallLocation: join(dir, 'old')
      })
    )
    await writeFile(join(dir, 'game.exe'), '')
    const result = await epicInventory(dir, dat)
    assert.equal(result.complete, true)
    assert.equal(result.games[0].installDir, dir)
    await writeFile(manifest, '{')
    assert.equal((await epicInventory(dir, dat)).complete, false)
    await writeFile(dat, 'broken')
    assert.equal((await epicInventory(dir, dat)).complete, false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
