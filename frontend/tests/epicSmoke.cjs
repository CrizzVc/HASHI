// Electron Main with real safeStorage, a synthetic profile and a temporary userData.
const { app, BrowserWindow, safeStorage, dialog } = require('electron')
const { buildSync } = require('esbuild')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')
const tmp = fs.mkdtempSync(join(require('node:os').tmpdir(), 'hashi-eas-'))
app.setPath('userData', tmp)
app.setPath('appData', tmp)
const write = (path, data) => fs.writeFileSync(path, JSON.stringify(data))
function load(name) {
  const outfile = join(tmp, name + '.cjs')
  buildSync({
    entryPoints: [join(__dirname, '..', 'src', 'main', name + '.ts')],
    outfile,
    platform: 'node',
    bundle: true,
    external: ['electron']
  })
  return require(outfile)
}

async function verifySession() {
  const { EpicAccount } = load('epicAccount')
  const file = join(tmp, 'test.bin')
  const config = {
    client: 'demo',
    secret: 'demo',
    deployment: 'demo',
    redirect: 'http://127.0.0.1'
  }
  let offline = false,
    refreshes = 0,
    revocations = 0,
    invalid = false
  const request = async (url, init) => {
    if (offline) throw Error('offline')
    if (url.endsWith('/token')) {
      const refresh = init.body.get('grant_type') === 'refresh_token'
      if (refresh) refreshes++
      if (invalid) return new Response(null, { status: 400 })
      return Response.json({
        account_id: 'id',
        access_token: 'synthetic-access',
        refresh_token: 'synthetic-refresh',
        expires_in: refresh ? 3600 : 1
      })
    }
    if (url.endsWith('/revoke')) {
      revocations++
      return new Response(null, { status: 204 })
    }
    return Response.json([{ accountId: 'id', displayName: 'Example' }])
  }
  const instance = () => new EpicAccount(file, safeStorage, config, async () => 'demo', request)
  const account = instance()
  assert.equal(await account.run('status'), null)
  const publicProfile = { id: 'id', name: 'Example' }
  assert.deepEqual(await account.run('login'), publicProfile)
  assert.equal(fs.readFileSync(file).includes('synthetic-'), false)
  assert.deepEqual(await instance().run('status'), publicProfile)
  assert.equal(refreshes, 1)
  offline = true
  assert.equal((await account.run('status')).warning, 'EPIC_NETWORK')
  assert.equal(fs.existsSync(file), true)
  offline = false
  await account.run('logout')
  assert.equal(revocations, 2)
  assert.equal(fs.existsSync(file), false)
  await account.run('login')
  invalid = true
  await assert.rejects(instance().run('status'), /EPIC_REFRESH/)
  assert.equal(fs.existsSync(file), false)
  const locked = new EpicAccount(
    file,
    { isEncryptionAvailable: () => false },
    config,
    async () => 'unused',
    request
  )
  await assert.rejects(locked.run('login'), /EPIC_STORAGE/)
  console.log(
    'OK encrypted session, reloading, refresh, offline, logout, failed refresh and unavailable vault'
  )
}

async function verifyIpc() {
  const { registerEpic, epicUnavailable } = load('epicSync')
  const html = pathToFileURL(join(__dirname, 'empty.html')).href
  const preload = join(tmp, 'fixture.cjs')
  fs.writeFileSync(
    preload,
    "const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('epic',{state:()=>ipcRenderer.invoke('epic:get-sync-status'),status:()=>ipcRenderer.invoke('epic:get-account-status'),options:()=>ipcRenderer.invoke('epic:get-library-settings'),save:v=>ipcRenderer.invoke('epic:update-library-settings',v),sync:m=>ipcRenderer.invoke('epic:sync-library',m)})"
  )
  const win = new BrowserWindow({ show: false, webPreferences: { preload, sandbox: true } })
  const games = join(tmp, 'games.json')
  const others = [
    { id: 'steam-42', exePath: 'steam://rungameid/42' },
    { id: 'xbox-a', exePath: 'example' }
  ]
  write(games, others)
  process.env.HASHI_EPIC_CLIENT_ID = 'demo'
  process.env.HASHI_EPIC_CLIENT_SECRET = 'test-only'
  delete process.env.HASHI_EPIC_DEPLOYMENT_ID
  registerEpic(() => win, games, html)
  await win.loadURL(html)
  const run = (expr) => win.webContents.executeJavaScript(expr)
  const state = await run('epic.state()')
  assert.deepEqual(state.missingConfig, ['Deployment ID'])
  assert.equal(JSON.stringify(state).includes('test-only'), false)
  assert.equal(process.env.HASHI_EPIC_CLIENT_SECRET, undefined)
  assert.equal(await run('epic.status()'), null)
  assert.equal(await run("epic.sync('startup')"), null)
  await assert.rejects(run('epic.save({invalid:true})'), /EPIC_SETTINGS/)
  await run('epic.options().then(o => epic.save({...o,autoSync:true,importUninstalled:true}))')
  process.env.ProgramData = tmp
  const dat = join(tmp, 'Epic', 'UnrealEngineLauncher', 'LauncherInstalled.dat')
  const dir = join(tmp, 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests')
  fs.mkdirSync(join(tmp, 'Epic', 'UnrealEngineLauncher'), { recursive: true })
  fs.mkdirSync(dir, { recursive: true })
  const manifest = join(dir, 'a.item')
  const exe = join(tmp, 'sample.exe')
  fs.writeFileSync(exe, '')
  write(dat, { InstallationList: [{ AppName: 'Demo', InstallLocation: tmp }] })
  write(manifest, {
    AppName: 'Demo',
    DisplayName: 'Example',
    InstallLocation: tmp,
    LaunchExecutable: 'sample.exe'
  })
  const json = join(tmp, 'catalog.json')
  write(json, [
    {
      asset: { appName: 'Other', namespace: 'other', catalogItemId: 'a' },
      catalog: { title: 'Other', categories: [{ path: 'applications' }] }
    }
  ])
  dialog.showOpenDialog = async () => ({ filePaths: [json] })
  const first = await run("epic.sync('file')")
  assert.equal(first.report.imported, 2)
  assert.equal(epicUnavailable(games, 'epic-Other'), true)
  assert.equal(epicUnavailable(games, 'epic-Demo'), false)
  assert.equal((await run("epic.sync('startup')")).report.imported, 0)
  fs.unlinkSync(exe)
  fs.unlinkSync(manifest)
  write(dat, { InstallationList: [] })
  const after = await run("epic.sync('manual')")
  assert.equal(after.report.updated, 1)
  assert.equal(epicUnavailable(games, 'epic-Demo'), true)
  assert.deepEqual(after.games.slice(0, 2), others)
  fs.writeFileSync(games, '{')
  await assert.rejects(run("epic.sync('manual')"), /EPIC_SAVE/)
  assert.equal(fs.readFileSync(games, 'utf8'), '{')
  win.destroy()
  console.log(
    'OK IPC, settings, install, JSON catalog, startup sync, uninstall, other stores and persistence errors'
  )
}

app
  .whenReady()
  .then(async () => {
    await verifySession()
    await verifyIpc()
    app.exit(0)
  })
  .catch((err) => {
    console.error(err)
    app.exit(1)
  })
app.on('quit', () => {
  try {
    fs.rmSync(tmp, { recursive: true, force: true })
  } catch {
    /* Chromium may still hold its cache. */
  }
})
