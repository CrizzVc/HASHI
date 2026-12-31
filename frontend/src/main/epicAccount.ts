import { promises as fs } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

type Vault = Pick<
  Electron.SafeStorage,
  'encryptString' | 'decryptString' | 'isEncryptionAvailable' | 'getSelectedStorageBackend'
>
type Credentials = { client?: string; secret?: string; deployment?: string; redirect: string }
type Session = { id: string; name: string; access: string; refresh?: string; expires: number }
const base = 'https://api.epicgames.dev/epic/'

export async function atomicWrite(path: string, content: string | Buffer): Promise<void> {
  const tmp = path + '.' + randomUUID()
  try {
    await fs.mkdir(dirname(path), { recursive: true })
    await fs.writeFile(tmp, content, { mode: 0o600, flag: 'wx' })
    await fs.rename(tmp, path)
  } catch {
    await fs.rm(tmp, { force: true }).catch(() => {})
    throw Error('EPIC_SAVE')
  }
}

export class EpicAccount {
  private busy = false
  constructor(
    private file: string,
    private vault: Vault,
    private config: Credentials,
    private authorize: (client: string) => Promise<string>,
    private request = fetch
  ) {}

  private checkVault(): void {
    if (
      !this.vault.isEncryptionAvailable() ||
      (process.platform === 'linux' &&
        ['basic_text', 'unknown'].includes(this.vault.getSelectedStorageBackend()))
    ) {
      throw Error('EPIC_STORAGE')
    }
  }

  private async read(): Promise<Session | null> {
    try {
      const data = await fs.readFile(this.file)
      this.checkVault()
      const item = JSON.parse(this.vault.decryptString(data))
      if (!item.id || !item.access || !Number.isFinite(item.expires)) throw Error()
      return item
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw Error('EPIC_STORAGE')
    }
  }

  private async post(route: string, fields: Record<string, string>): Promise<Response> {
    const { client, secret, deployment } = this.config
    if (!client || !secret || !deployment) throw Error('EPIC_CONFIG')
    try {
      return await this.request(base + 'oauth/v2/' + route, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        headers: {
          Authorization: 'Basic ' + Buffer.from(client + ':' + secret).toString('base64')
        },
        body: new URLSearchParams(fields)
      })
    } catch {
      throw Error('EPIC_NETWORK')
    }
  }

  private async exchange(fields: Record<string, string>, previous?: Session): Promise<Session> {
    const result = await this.post('token', { ...fields, deployment_id: this.config.deployment! })
    if (result.status >= 500 || result.status === 429) throw Error('EPIC_NETWORK')
    if (!result.ok) throw Error(previous ? 'EPIC_REFRESH' : 'EPIC_AUTH')
    const data = await result.json().catch(() => null)
    if (
      !data ||
      typeof data.account_id !== 'string' ||
      !data.account_id ||
      typeof data.access_token !== 'string' ||
      !data.access_token ||
      !Number.isFinite(data.expires_in) ||
      data.expires_in <= 0 ||
      (previous && previous.id !== data.account_id)
    )
      throw Error('EPIC_RESPONSE')
    const session = {
      id: data.account_id,
      name: previous?.name || data.account_id,
      access: data.access_token,
      refresh: data.refresh_token || previous?.refresh,
      expires: Date.now() + data.expires_in * 1000
    }
    if (previous) await this.save(session)
    return session
  }

  private async save(session: Session): Promise<void> {
    this.checkVault()
    await atomicWrite(this.file, this.vault.encryptString(JSON.stringify(session)))
  }

  async run(
    operation: 'login' | 'status' | 'logout'
  ): Promise<{ id: string; name: string; warning?: string } | null> {
    if (this.busy) throw Error('EPIC_PENDING')
    this.busy = true
    try {
      if (operation === 'logout') {
        const stored = await this.read().catch(() => null)
        await fs.rm(this.file, { force: true }).catch(() => {
          throw Error('EPIC_SAVE')
        })
        if (stored) {
          const revoked = await Promise.allSettled(
            [stored.refresh, stored.access]
              .filter(Boolean)
              .map((token) => this.post('revoke', { token: token! }))
          )
          if (revoked.some((r) => r.status === 'rejected' || !r.value.ok))
            throw Error('EPIC_REVOKE')
        }
        return null
      }
      let session = await this.read()
      const restoring = !!session
      if (!session) {
        if (operation === 'status') return null
        this.checkVault()
        const { client, secret, deployment, redirect } = this.config
        if (!client || !secret || !deployment) throw Error('EPIC_CONFIG')
        session = await this.exchange({
          grant_type: 'authorization_code',
          code: await this.authorize(client),
          redirect_uri: redirect
        })
      }
      const refresh = async (old: Session): Promise<Session> => {
        if (!old.refresh) throw Error('EPIC_EXPIRED')
        return this.exchange({ grant_type: 'refresh_token', refresh_token: old.refresh }, old)
      }
      const profile = (access: string, id: string): Promise<Response> =>
        this.request(base + 'id/v2/accounts?accountId=' + encodeURIComponent(id), {
          headers: { Authorization: 'Bearer ' + access },
          signal: AbortSignal.timeout(12000),
          redirect: 'error'
        }).catch(() => {
          throw Error('EPIC_NETWORK')
        })
      const expired = restoring && session.expires <= Date.now() + 30000
      if (expired) session = await refresh(session)
      let result = await profile(session.access, session.id)
      if (result.status === 401 && !expired) {
        session = await refresh(session)
        result = await profile(session.access, session.id)
      }
      if (result.status === 401 || result.status === 403) throw Error('EPIC_EXPIRED')
      if (!result.ok) throw Error('EPIC_NETWORK')
      const accounts = await result.json().catch(() => null)
      const account = Array.isArray(accounts) && accounts.find((a) => a?.accountId === session.id)
      if (!account || typeof account.displayName !== 'string') throw Error('EPIC_RESPONSE')
      if (operation === 'login' || session.name !== account.displayName) {
        session.name = account.displayName
        await this.save(session)
      }
      return { id: session.id, name: session.name }
    } catch (err) {
      const code = err instanceof Error ? err.message : ''
      if (['EPIC_REFRESH', 'EPIC_EXPIRED'].includes(code)) {
        await fs.rm(this.file, { force: true }).catch(() => {
          throw Error('EPIC_SAVE')
        })
      }
      if (operation === 'status' && ['EPIC_NETWORK', 'EPIC_CONFIG'].includes(code)) {
        const saved = await this.read()
        if (saved) return { id: saved.id, name: saved.name, warning: code }
      }
      throw err
    } finally {
      this.busy = false
    }
  }
}
