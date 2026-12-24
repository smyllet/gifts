import { test } from '@japa/runner'
import { HttpContextFactory, RequestFactory } from '@adonisjs/core/factories/http'
import { returnPath, toSameAddress } from '#services/return_path'

test('AUTH-14 confines the return URL to the current application', ({ assert }) => {
  assert.equal(
    returnPath('/?at=home&from=https://other.example'),
    '/?at=home&from=https://other.example'
  )
  for (const candidate of [
    '//other.example',
    '/\\other.example',
    'https://other.example',
    '/%2fother.example',
    '/%255cother.example',
    '/%09/other.example',
    '/%252fother.example',
    '/%0a/other.example',
    ' /home',
    '/',
  ])
    assert.equal(returnPath(candidate), '/')
})

test('AUTH-14 keeps a return URL of 2,048 characters and no longer one', ({ assert }) => {
  const longest = '/?q='.padEnd(2048, 'a')
  assert.equal(returnPath(longest), longest)
  assert.equal(returnPath(`${longest}a`), '/')
})

test('AUTH-14 asks for the same address again, however long, within the application', ({
  assert,
}) => {
  const askedAgain = (url: string) => {
    const request = new RequestFactory().merge({ url }).create()
    const ctx = new HttpContextFactory().merge({ request }).create()
    toSameAddress(ctx)
    return ctx.response.getHeader('location')
  }
  const long = '/me?tab='.padEnd(3000, 'a')
  assert.equal(askedAgain(long), long)
  assert.equal(askedAgain('//other.example/me'), '/')
})
