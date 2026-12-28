import { execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'

export const projectRoot = fileURLToPath(new URL('../../', import.meta.url))

export function docker(args: string[]): string {
  return execFileSync('docker', args, {
    cwd: projectRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

export async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close()
        reject(new Error('Failed to allocate a free TCP port'))
        return
      }
      const { port } = address
      server.close(() => resolve(port))
    })
    server.on('error', reject)
  })
}

export async function waitForHealth(baseUrl: string, containerName: string, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  let lastError = 'no attempt made'

  while (Date.now() < deadline) {
    const state = docker(['inspect', '-f', '{{.State.Running}}', containerName])
    if (state !== 'true') {
      const logs = docker(['logs', containerName])
      throw new Error(`Container ${containerName} exited unexpectedly:\n${logs}`)
    }

    try {
      const response = await fetch(`${baseUrl}/health/live`)
      if (response.status === 200) {
        return response
      }
      lastError = `HTTP ${response.status}`
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
  }

  const logs = docker(['logs', containerName])
  throw new Error(
    `Timed out waiting for ${baseUrl}/health/live (${lastError}). Container logs:\n${logs}`
  )
}
