import { shell } from 'electron'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'

export const redirect = 'http://127.0.0.1:47836/epic'
let linking = false

export async function authorizeEpic(client: string): Promise<string> {
  if (linking) throw Error('EPIC_PENDING')
  linking = true
  try {
    const state = randomUUID()
    const params = new URLSearchParams({
      client_id: client,
      redirect_uri: redirect,
      response_type: 'code',
      scope: 'basic_profile',
      state
    })
    const code = await new Promise<string>((resolve, reject) => {
      const server = createServer((req, res) => {
        let url: URL
        try {
          url = new URL(req.url || '/', redirect)
        } catch {
          res.writeHead(400).end()
          return
        }
        if (
          req.method !== 'GET' ||
          url.origin !== new URL(redirect).origin ||
          url.pathname !== '/epic' ||
          url.searchParams.get('state') !== state
        ) {
          res.writeHead(400).end()
          return
        }
        const value = url.searchParams.get('code')
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store'
        })
        res.end(
          'Vuelve a HASHI para comprobar el resultado. / Return to HASHI to check the result.'
        )
        stop()
        if (value) resolve(value)
        else reject(Error('EPIC_CANCEL'))
      })
      const stop = (): void => {
        clearTimeout(timer)
        server.close()
      }
      const fail = (): void => {
        stop()
        reject(Error('EPIC_CANCEL'))
      }
      const timer = setTimeout(fail, 180000)
      server.once('error', fail)
      server.listen(47836, '127.0.0.1', () => {
        shell.openExternal('https://www.epicgames.com/id/authorize?' + params).catch(fail)
      })
    })
    return code
  } finally {
    linking = false
  }
}
