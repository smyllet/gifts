/**
 * Names each sending of a form: sent again as it is after a lost answer, it keeps its name, and the
 * server creates nothing twice. Anything changed makes it another one, as does `renew`.
 */
export function useSendId() {
  let sent: string | undefined
  let sendId = ''
  return {
    renew: () => (sent = undefined),
    named<T extends object>(body: T) {
      const content = JSON.stringify(body)
      if (content !== sent) sendId = crypto.randomUUID()
      sent = content
      return { ...body, sendId }
    },
  }
}
