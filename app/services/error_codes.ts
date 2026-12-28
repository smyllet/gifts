/** What the log may say of an error whose message names a file of the server, or a site. */
export function errorCodes(error: unknown) {
  const { code, cause } = error as { code?: unknown; cause?: unknown }
  return { code, cause: cause instanceof Error && 'code' in cause ? cause.code : undefined }
}
