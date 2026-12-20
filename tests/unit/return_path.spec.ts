import { test } from '@japa/runner'
import { returnPath } from '#services/return_path'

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
