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
  try {
    for (let attempt = 0; attempt < 20; attempt++) {
      const probe = await fetch(`${production.baseUrl}/invitation/unknown`, {
        headers: { 'X-Forwarded-For': `198.51.100.${attempt + 1}, 192.0.2.1` },
      })
      assert.equal(probe.status, 404)
    }
    const limited = await fetch(`${production.baseUrl}/invitation/unknown`, {
      headers: { 'X-Forwarded-For': '198.51.100.77, 192.0.2.1' },
    })
    assert.equal(limited.status, 429)
    const another = await fetch(`${production.baseUrl}/invitation/unknown`, {
      headers: { 'X-Forwarded-For': '192.0.2.2' },
    })
    assert.equal(another.status, 404)
  } finally {
    await production.cleanup()
  }
})
