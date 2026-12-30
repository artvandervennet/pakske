import { z } from 'zod'
import type { SantaGroupRow } from './santa'

export interface OwnedList {
  token: string
  title: string
  wishes: number
  owners: string[]
  sharedWith: string[]
}

/** Nothing about buyers is in here. */
export const publicWishSchema = z.strictObject({
  id: z.number().int(),
  title: z.string(),
  description: z.string().nullable(),
  urls: z.array(z.string()),
  image: z.string().nullable(),
  imageFromLink: z.boolean(),
  quantity: z.number().int().nullable(),
  price: z.strictObject({ cents: z.number().int(), currency: z.string(), fromLink: z.boolean() }).nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type PublicWish = z.infer<typeof publicWishSchema>

export const receivedGiftSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  image: z.string().nullable(),
  from: z.string().nullable(),
  quantity: z.number().int(),
  /** How many of the wish this giver can have given: at most what was asked for, less what others gave. */
  most: z.number().int(),
  receivedOn: z.string().nullable(),
  useBy: z.string().nullable(),
  used: z.boolean(),
  /** What the person wrote with it for themselves. */
  note: z.string().nullable(),
  /** Taking the check off the wish would lose something that a new check doesn't bring back. */
  detailed: z.boolean(),
})

export type ReceivedGift = z.infer<typeof receivedGiftSchema>

export interface ReceivedView {
  gifts: ReceivedGift[]
  /** Names to choose from for who gave something. */
  names: string[]
}

/** What the fields of the wish editor read, on a wish and on an idea alike. */
export type EditableWish = Pick<PublicWish, 'id' | 'title' | 'description' | 'urls' | 'image' | 'imageFromLink' | 'quantity' | 'price'>

/** What someone thinks of giving, on someone else's list. Only that person gets it. */
export interface Idea extends EditableWish {
  quantity: number
  giving: boolean
}

// Each shape is strict, so a field that belongs to another role fails to parse.

const sharedWith = z.array(z.string())

/** The titles of other lists the wish is on, as far as whoever put it there lets them be named. */
const alsoOn = z.array(z.string())

const section = z.number().int().nullable()

export const anonWishSchema = z.strictObject({
  ...publicWishSchema.shape,
  role: z.literal('anon'),
  sharedWith,
  alsoOn,
  section,
})

export const ownerWishSchema = z.strictObject({
  ...publicWishSchema.shape,
  role: z.literal('owner'),
  /** How many of it they say they got. */
  mine: z.number().int(),
  got: z.array(receivedGiftSchema),
  /** How many they said they give of it before it became theirs as well. */
  gives: z.number().int(),
  sharedWith,
  alsoOn,
  coOwners: z.array(z.strictObject({
    id: z.number().int(),
    name: z.string(),
    canUnlink: z.boolean(),
  })),
  alsoElsewhere: z.boolean(),
  hideOwners: z.boolean(),
  otherLists: z.array(z.strictObject({ token: z.string(), title: z.string() })),
  listsShown: z.boolean(),
  section,
})

export const buyerWishSchema = z.strictObject({
  ...publicWishSchema.shape,
  role: z.literal('buyer'),
  sharedWith,
  alsoOn,
  section,
  removed: z.boolean(),
  bought: z.number().int(),
  mine: z.number().int(),
  /** How many its owners say they got. */
  received: z.number().int(),
  /** The viewer's own day to give it, and whether the owners were shown it since. */
  giveOn: z.string().nullable(),
  given: z.boolean(),
  purchases: z.array(z.strictObject({
    name: z.string().nullable(),
    quantity: z.number().int(),
    mine: z.boolean(),
    anonymous: z.boolean(),
  })),
  notes: z.array(z.strictObject({
    id: z.string(),
    author: z.string().nullable(),
    body: z.string(),
    createdAt: z.string(),
    mine: z.boolean(),
    edited: z.boolean(),
  })),
})

export type AnonWish = z.infer<typeof anonWishSchema>
export type OwnerWish = z.infer<typeof ownerWishSchema>
export type BuyerWish = z.infer<typeof buyerWishSchema>
export type WishView = AnonWish | OwnerWish | BuyerWish

export interface ThreadMessage {
  id: string
  fromOwner: boolean
  owner: string | null
  mine: boolean
  body: string
  createdAt: string
  edited: boolean
}

export interface ListThread {
  id: string
  messages: ThreadMessage[]
}

export interface ListSection {
  id: number
  title: string
  folded: boolean
}

export interface ListView {
  token: string
  title: string
  note: string | null
  owners: string[]
  viewerOwnsList: boolean
  deleted: boolean
  old: boolean
  sections: ListSection[]
  wishes: WishView[]
  ownersToBefriend?: { id: number, name: string, state: 'none' | 'asked' | 'friends' }[]
  coOwners?: { id: number, name: string, canRemove: boolean }[]
  drewOwners?: string[]
  threads?: ListThread[]
  /** The viewer's own, and left out for an owner of the list. */
  ideas?: Idea[]
  /** Whether the viewer gets a mail about new wishes; left out where the site can't send one. */
  following?: boolean
}

export interface OpenedList {
  token: string
  title: string
  owners: string[]
  deleted: boolean
  santa?: string[]
}

export interface ShownList {
  token: string
  title: string
  owners: string[]
  by: string[]
}

export interface MyLists {
  lists: { token: string, title: string }[]
  last: string | null
}

/** It never holds the token of the list it came from, so the link can't be used to reach that list later. */
export interface InviteView {
  kind: 'wishes' | 'list'
  mode: 'linked' | 'copy'
  hidden: boolean
  state: 'open' | 'closed' | 'expired' | 'own' | 'used'
  from: string
  yours: boolean
  listTitle: string
  joined: string | null
  wishes: { id: number, title: string, image: string | null, owned: boolean }[]
  mine: MyLists
}

export type NoticeKind = 'wish_linked' | 'wish_unlinked' | 'joint_link_used' | 'list_joined' | 'list_relinked' | 'friend_accepted' | 'friend_link_used' | 'list_shown' | 'sent_copy' | 'sent_linked' | 'sent_list' | 'share_accepted' | 'list_removed' | 'santa_joined' | 'santa_joined_late' | 'santa_drawn' | 'santa_redrawn' | 'santa_lapsed' | 'santa_removed' | 'list_message' | 'message_answered' | 'wishes_added' | 'gift_expires' | 'wish_gone'

/** A wish as a notice about new ones shows it. */
export interface NewWish { id: number, title: string, price: Price | null }

/** Never about what someone else ticked, and a `list_message` names nobody. */
export interface NoticeView {
  id: string
  kind: NoticeKind
  actor: string
  /** 0 for `list_message`, as who wrote to the owners is never sent, and for `gift_expires` and `wish_gone`, which are from nobody. */
  actorId: number
  picture: string | null
  title: string
  more: number
  token: string | null
  wishId: number | null
  invite: string | null
  santa: string | null
  /** Of `wish_gone`: the list the wish was on. */
  list?: string
  /** Of `wishes_added` and `wish_gone`: whose list it is. */
  owners?: string[]
  /** Of `wishes_added`: what is new. */
  wishes?: NewWish[]
  /** Of `gift_expires`: the reader's own gift, and the last day to use it. */
  gift?: { id: string, useBy: string }
  canUndo: boolean
  fresh: boolean
  createdAt: string
}

export interface GivenWish {
  id: number
  title: string
  image: string | null
  mine: number
  inHand: boolean
  giveOn: string | null
  given: boolean
  quantity: number | null
  token: string
  listTitle: string
  removed: boolean
}

/** An idea someone ticked: what they give that the person it is for didn't ask. */
export interface GivenIdea {
  id: number
  title: string
  image: string | null
  quantity: number
  inHand: boolean
  token: string
  listTitle: string
  listDeleted: boolean
}

export interface GivenGroup {
  names: string[]
  wishes: GivenWish[]
}

export interface OwnGift {
  id: number
  title: string
  forName: string
  inHand: boolean
}

export interface GivingGroup extends GivenGroup {
  own: OwnGift[]
  ideas: GivenIdea[]
}

export interface ListLink {
  token: string
  title: string
}

/**
 * Someone the person may still look for a present for: an account with a list on their page
 * or whom they drew, or a name they added themselves.
 */
export type ToFindPerson =
  | { kind: 'person', id: number, name: string, lists: ListLink[] }
  | { kind: 'name', id: number, name: string }

export interface SkippedPerson {
  id: number
  name: string
}

export interface ToFind {
  people: ToFindPerson[]
  /** Whom they took off, who would be in `people` otherwise: to put back by name. */
  skipped: SkippedPerson[]
}

export const HOME_LISTS = 5

export interface HomeView {
  owned: OwnedList[]
  ownedTotal: number
  opened: OpenedList[]
  openedTotal: number
  given: GivingGroup[]
  toFind: ToFind
  /** The next few gifts that have to be used, the soonest first. */
  deadlines: ReceivedGift[]
  santa: SantaGroupRow[]
}

export interface ListsView {
  owned: OwnedList[]
  opened: OpenedList[]
}
