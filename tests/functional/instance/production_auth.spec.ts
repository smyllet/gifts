import { request } from 'node:https'
import { test } from '@japa/runner'
import { startProductionServer } from '../../browser/production_server.js'

test('DEP-3 has no development login route and refuses the CLI in a production build', async ({
  assert,
}) => {
  const production = await startProductionServer()
  try {
    const { stdout } = await production.command('list:routes')
    assert.notInclude(stdout, 'dev_login.show')
    assert.include(production.logs(), 'TRUSTED_PROXIES is empty')
    const response = await fetch(`${production.baseUrl}/dev-login/fixture`, { redirect: 'manual' })
    assert.equal(response.status, 404)
    const refusal = await production.command('dev:login', 'Églantelle').then(
      () => null,
      (error) => ({ code: error.code, output: error.stdout + error.stderr })
    )
    assert.equal(refusal?.code, 1)
    assert.include(refusal?.output, 'réservé au développement et aux tests')
  } finally {
    await production.cleanup()
  }
})

test('A16 trusts only the address supplied by the known reverse proxy', async ({ assert }) => {
  const production = await startProductionServer({ trustedProxies: '127.0.0.1' })
  function throughProxy(address: string, claimedAddress: string, cookies: string[] = []) {
    const { port } = new URL(production.httpsUrl)
    const xsrf = cookies.find((cookie) => cookie.startsWith('XSRF-TOKEN='))?.split('=')[1]
    return new Promise<{ status?: number; cookies: string[] }>((resolve, reject) => {
      const req = request(
        {
          host: '127.0.0.1',
          port,
          path: cookies.length ? '/link/invitation/unknown' : '/login',
          method: cookies.length ? 'POST' : 'GET',
          localAddress: address,
          // The build harness generates an ephemeral certificate for localhost.
          rejectUnauthorized: false,
          headers: {
            'X-Forwarded-For': claimedAddress,
            'X-XSRF-TOKEN': xsrf ?? '',
            'Cookie': cookies.join('; '),
            'Accept': 'application/json',
          },
        },
        (response) => {
          response.resume()
          response.on('end', () =>
            resolve({
              status: response.statusCode,
              cookies: (response.headers['set-cookie'] ?? []).map((cookie) => cookie.split(';')[0]),
            })
          )
        }
      )
      req.on('error', reject)
      req.end()
    })
  }
  try {
    const guest = await throughProxy('127.0.0.2', '198.51.100.77')
    assert.equal(guest.status, 200)
    assert.notInclude(production.logs(), 'TRUSTED_PROXIES is empty')
    for (let attempt = 0; attempt < 20; attempt++) {
      const status = await throughProxy('127.0.0.2', `198.51.100.${attempt + 1}`, guest.cookies)
      assert.equal(status.status, 404)
    }
    const limited = await throughProxy('127.0.0.2', '198.51.100.77', guest.cookies)
    assert.equal(limited.status, 429)
    const another = await throughProxy('127.0.0.3', '198.51.100.77', guest.cookies)
    assert.equal(another.status, 404)
  } finally {
    await production.cleanup()
  }
})
