import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import { join, relative, isAbsolute } from 'node:path'
import { promisify } from 'node:util'

type StoreGame = { id: string; name: string; exePath: string; iconDataUrl?: string | null }

export function epicGame(item: Record<string, unknown>): StoreGame | null {
  const { AppName, DisplayName, CatalogNamespace, CatalogItemId, LaunchExecutable } = item
  if (
    typeof AppName !== 'string' ||
    !AppName ||
    typeof DisplayName !== 'string' ||
    !LaunchExecutable ||
    item.bIsIncompleteInstall ||
    item.bIsApplication === false ||
    (item.MainGameAppName && item.MainGameAppName !== AppName)
  )
    return null
  const categories = Array.isArray(item.AppCategories) ? item.AppCategories : []
  if (
    CatalogNamespace === 'ue' ||
    AppName.startsWith('UE_') ||
    (categories.includes('addons') && !categories.includes('addons/launchable')) ||
    categories.some((c) => ['plugins', 'plugins/engine', 'tools', 'digitalextras'].includes(c)) ||
    (Array.isArray(item.CompatibleApps) &&
      item.CompatibleApps.some((c) => String(c).startsWith('UE_'))) ||
    String(item.TechnicalType).includes('plugins/engine')
  )
    return null
  const key =
    CatalogNamespace && CatalogItemId
      ? [CatalogNamespace, CatalogItemId, AppName].join(':')
      : AppName
  return {
    id: 'epic-' + AppName,
    name: DisplayName,
    exePath:
      'com.epicgames.launcher://apps/' + encodeURIComponent(key) + '?action=launch&silent=true'
  }
}

export async function epicInventory(
  directory = join(
    process.env.ProgramData || 'C:\\ProgramData',
    'Epic',
    'EpicGamesLauncher',
    'Data',
    'Manifests'
  ),
  listPath = join(directory, '..', '..', '..', 'UnrealEngineLauncher', 'LauncherInstalled.dat')
): Promise<{ games: EpicEntry[]; complete: boolean; warnings: string[]; listed: Set<string> }> {
  const warnings = new Set<string>()
  const listed = new Map<string, string>()
  const games = new Map<string, EpicEntry>()
  let validList = false
  try {
    const data = JSON.parse((await fs.readFile(listPath, 'utf8')).replace(/^\uFEFF/, ''))
    if (!Array.isArray(data.InstallationList)) throw Error()
    for (const entry of data.InstallationList) {
      if (typeof entry.AppName !== 'string' || typeof entry.InstallLocation !== 'string')
        throw Error()
      listed.set(entry.AppName, entry.InstallLocation)
    }
    validList = true
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') warnings.add('EPIC_MANIFEST')
  }
  let files: string[] = []
  try {
    files = await fs.readdir(directory)
  } catch (err) {
    warnings.add((err as NodeJS.ErrnoException).code === 'ENOENT' ? 'EPIC_NO_LOCAL' : 'EPIC_MANIFEST')
  }
  for (const file of files.filter((name) => /\.item$/i.test(name))) {
    try {
      const item = JSON.parse(
        (await fs.readFile(join(directory, file), 'utf8')).replace(/^\uFEFF/, '')
      )
      if (!item?.AppName) throw Error()
      const game = epicGame(item)
      if (!game || !item.InstallLocation) continue
      const installDir = listed.get(item.AppName) || item.InstallLocation
      if (!isAbsolute(installDir) || !isAbsolute(join(installDir, item.LaunchExecutable)))
        throw Error()
      const executable = join(installDir, item.LaunchExecutable)
      if (relative(installDir, executable).startsWith('..')) throw Error()
      if (!(await fs.stat(executable)).isFile()) throw Error()
      games.set(game.id, {
        ...game,
        installDir,
        executable,
        isInstalled: true,
        appName: item.AppName,
        namespace: item.CatalogNamespace,
        catalogItemId: item.CatalogItemId
      })
    } catch {
      warnings.add('EPIC_MANIFEST')
    }
  }
  return {
    games: [...games.values()],
    complete: validList && !warnings.size,
    warnings: [...warnings],
    listed: new Set(listed.keys())
  }
}

export async function scanEpic(directory?: string): Promise<StoreGame[]> {
  return (await epicInventory(directory)).games.map(({ id, name, exePath }) => ({
    id,
    name,
    exePath
  }))
}

const scanScript = String.raw`
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$start = @{}
Get-StartApps | ForEach-Object { $start[$_.AppID] = $_.Name }
$games = @(Get-AppxPackage -ErrorAction Stop | Where-Object { !$_.IsFramework -and !$_.IsResourcePackage -and $_.InstallLocation } | ForEach-Object {
  $pkg = $_
  try {
    $dir = $pkg.InstallLocation
    $config = (Test-Path -LiteralPath "$dir\MicrosoftGame.config") -or (Test-Path -LiteralPath "$dir\Content\MicrosoftGame.config")
    $manifest = Get-AppxPackageManifest -Package $pkg.PackageFullName -ErrorAction Stop
    if ($config -or $manifest.OuterXml -match 'windows\.game\b|ms-xbl-|xboxlive|Microsoft\.Xbox\.Services') {
      foreach ($app in $manifest.Package.Applications.Application) {
        $id = $pkg.PackageFamilyName + '!' + $app.Id
        if ($start[$id] -and $pkg.Name -notmatch '^Microsoft\.(Xbox|GamingApp|GamingServices|GameBar)') {
          $icon = $null
          $logo = [string]$app.VisualElements.Square150x150Logo
          if ($logo) {
            $file = Get-Item -LiteralPath (Join-Path $dir $logo) -ErrorAction SilentlyContinue
            if ($file -and $file.Length -lt 131072 -and $file.Extension -eq '.png') {
              $icon = 'data:image/png;base64,' + [Convert]::ToBase64String([IO.File]::ReadAllBytes($file.FullName))
            }
          }
          [pscustomobject]@{ name=$start[$id]; appId=$id; iconDataUrl=$icon }
        }
      }
    }
  } catch { continue }
})
ConvertTo-Json -InputObject $games -Compress
`

export const microsoftPath = /^shell:AppsFolder\\[\w.-]+_[\w]+![\w.-]+$/i
export const epicPath =
  /^com\.epicgames\.launcher:\/\/apps\/(?:[\w.~!-]|%[0-9a-f]{2})+\?action=launch&silent=true$/i

export async function scanMicrosoft(): Promise<StoreGame[]> {
  if (process.platform !== 'win32') return []
  const { stdout } = await promisify(execFile)(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', scanScript],
    { windowsHide: true, timeout: 60000, maxBuffer: 32 * 1024 * 1024 }
  )
  const apps: { appId: string; name: string; iconDataUrl: string | null }[] = JSON.parse(stdout)
  return apps
    .map(({ appId, name, iconDataUrl }) => ({
      id: 'xbox-' + appId,
      name,
      iconDataUrl,
      exePath: 'shell:AppsFolder\\' + appId
    }))
    .filter((game) => microsoftPath.test(game.exePath))
}
