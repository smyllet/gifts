export function isPrivateLinkPath(path: string) {
  const pattern = /^\/(?:invitation|recovery|device|link|dev-login|p)(?:\/|\?|$)/
  if (pattern.test(path)) return true
  try {
    return pattern.test(decodeURIComponent(path))
  } catch {
    return false
  }
}
