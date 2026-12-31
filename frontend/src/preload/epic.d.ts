interface EpicOptions {
  detectLocal: boolean
  importInstalled: boolean
  importUninstalled: boolean
  autoSync: boolean
  updateMetadata: boolean
}
interface EpicReport {
  found: number
  imported: number
  updated: number
  skipped: number
  warnings: string[]
  lastSync: string
}
interface EpicEntry {
  id: string
  name: string
  exePath: string
  appName?: string
  namespace?: string
  catalogItemId?: string
  sandboxType?: string
  isInstalled?: boolean
  installDir?: string
  executable?: string
  source?: string
  platformId?: string
  description?: string
  releaseDate?: string
  gridImageUrl?: string | null
  heroImageUrl?: string | null
  iconDataUrl?: string | null
  playtimeMinutes?: number
  lastPlayed?: string | null
  createdAt?: string
  color?: string
  isSteam?: boolean
  steamAppId?: string | null
  epicMetadata?: Record<string, string>
  lastSyncedAt?: string
}
type EpicProfile = { id: string; name: string; warning?: string }
interface EpicState {
  missingConfig: string[]
  options: EpicOptions
  report: EpicReport | null
  syncing: boolean
}
interface EpicSyncResult {
  report: EpicReport
  games: EpicEntry[]
}
