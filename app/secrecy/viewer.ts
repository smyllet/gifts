/** Who is reading. A Secret is never read without one. */
export type Viewer =
  { kind: 'person'; personId: string } | { kind: 'guest'; confirmedNotRecipient: boolean }

export function personViewer(personId: string): Viewer {
  return { kind: 'person', personId }
}
