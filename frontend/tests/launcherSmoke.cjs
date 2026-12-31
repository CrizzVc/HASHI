// Run with electron tests/launcherSmoke.cjs. Uses isolated, in-memory test data.
const { app, BrowserWindow } = require('electron')
const { buildSync } = require('esbuild')
const { join } = require('node:path')
const { pathToFileURL } = require('node:url')

app.whenReady().then(async () => {
  const result = buildSync({
    entryPoints: [join(__dirname, 'launcherSmoke.jsx')], bundle: true, write: false, loader: { '.png': 'dataurl' },
    jsx: 'automatic', outdir: 'build-test', define: { 'process.env.NODE_ENV': '"production"' }
  })
  const win = new BrowserWindow({ show: false, webPreferences: {
    offscreen: true, partition: 'hashi-smoke', sandbox: true, backgroundThrottling: false
  } })
  win.webContents.on('paint', () => {})
  await win.loadURL(pathToFileURL(join(__dirname, 'empty.html')).href)
  const css = result.outputFiles.find(f => f.path.endsWith('.css')).text
  await win.webContents.insertCSS(css)
  const js = result.outputFiles.find(f => f.path.endsWith('.js')).text
  const message = await win.webContents.executeJavaScript(js + '\nwindow.finished')
  console.log(message)
  app.exit(0)
}).catch(error => { console.error(error); app.exit(1) })
