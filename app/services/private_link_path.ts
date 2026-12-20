export function isPrivateLinkPath(path: string) {
  const pattern = /^\/(?:invitation|link|dev-login)(?:\/|\?|$)/
  if (pattern.test(path)) return true
  try {
    return pattern.test(decodeURIComponent(path))
  } catch {
    return false
  }
}
