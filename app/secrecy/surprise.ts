import type { Person } from '#services/lists'

export type Surprise = {
  id: string
  list_id: string
  author_person_id: string | null
  title: string
  note: string | null
  url: string | null
  price_cents: number | null
  image_id: string | null
}

/** A Surprise as a reader sees it, with who proposes it: nobody any more once deleted. */
export type ReadSurprise = Surprise & {
  author: Person | null
  /** Whether this reader proposes it, or manages the Person who does. */
  acted: boolean
}
