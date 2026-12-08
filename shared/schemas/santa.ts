import type { MyLists } from './list'

/** How many people a draw needs. With fewer, everyone would know who drew them. */
export const SANTA_MIN_MEMBERS = 3

export interface SantaGroupRow {
  token: string
  title: string
  members: number
  drawn: boolean
  again: boolean
  organiser: boolean
}

export interface SantaMember {
  id: number
  name: string
  picture: string | null
  you: boolean
  organiser: boolean
  list: { token: string, title: string } | null
  waiting: boolean
}

export interface SantaGuestView {
  role: 'guest'
  title: string
  organiser: string
  members: number
  state: 'open' | 'drawn' | 'full'
  mine: MyLists
}

export interface SantaMemberView {
  role: 'member'
  token: string
  title: string
  drawn: boolean
  lapsed: boolean
  organiser: boolean
  members: SantaMember[]
  lists: { token: string, title: string }[]
  list: string | null
  pick: { id: number, name: string, picture: string | null, list: { token: string, title: string } | null } | null
  waits: 'lapsed' | 'late' | 'gone' | null
}

export type SantaView = SantaGuestView | SantaMemberView
