import { get } from 'node:https'
import { test } from '@japa/runner'
import { startProductionServer } from '../../browser/production_server.js'

test('DEP-3 has no development login route and refuses the CLI in a production build', async ({
  assert,
}) => {
  const production = await startProductionServer()
  try {
    const { stdout } = await production.command('list:routes')
    assert.notInclude(stdout, 'dev_login.show')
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
  function throughProxy(address: string, claimedAddress: string) {
    const { port } = new URL(production.httpsUrl)
    return new Promise<number | undefined>((resolve, reject) => {
      get(
        {
          host: '127.0.0.1',
          port,
          path: '/invitation/unknown',
          localAddress: address,
          // The build harness generates an ephemeral certificate for localhost.
          rejectUnauthorized: false,
          headers: { 'X-Forwarded-For': claimedAddress },
        },
        (response) => {
          response.resume()
          response.on('end', () => resolve(response.statusCode))
        }
      ).on('error', reject)
    })
  }
  try {
    for (let attempt = 0; attempt < 20; attempt++) {
      const status = await throughProxy('127.0.0.2', `198.51.100.${attempt + 1}`)
      assert.equal(status, 404)
    }
    const limited = await throughProxy('127.0.0.2', '198.51.100.77')
    assert.equal(limited, 429)
    const another = await throughProxy('127.0.0.3', '198.51.100.77')
    assert.equal(another, 404)
  } finally {
    await production.cleanup()
  }
})
