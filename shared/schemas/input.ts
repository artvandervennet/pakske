import { z } from 'zod'
import { isCurrency, PRICE_MAX_CENTS } from '../utils/price'
import { MAX_LINKS, PRICE_CURRENCIES, WISH_TITLE_MAX } from '../utils/wish-edit'
import { IMPORT_MAX } from '../utils/wish-import'

// What people submit. Every message is a code; the client translates `fields.<code>`.

const requiredText = (max: number) => z.string('required').trim().min(1, 'required').max(max, 'too_long')
const optionalText = (max: number) => z.string('invalid').trim().max(max, 'too_long').nullish().transform(v => v || null)

function isHttpUrl(value: string) {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  }
  catch {
    return false
  }
}

const email = z.string('required').trim().toLowerCase().min(1, 'required').max(254, 'too_long').pipe(z.email('invalid_email'))
const newPassword = z.string('required').min(8, 'password_short').max(128, 'too_long')
const amount = z.number('invalid_amount').int('invalid_amount').min(1, 'invalid_amount').max(999, 'invalid_amount')

/** The page's language: for what Firebase mails, and for the name of a new account's first list. */
export const mailLocale = z.enum(['nl', 'en']).default('nl')

export const registerInput = z.object({
  email,
  displayName: requiredText(60),
  password: newPassword,
  locale: mailLocale,
})

export const loginInput = z.object({
  email: z.string('required').trim().toLowerCase().min(1, 'required').max(254, 'too_long'),
  password: z.string('required').min(1, 'required').max(128, 'too_long'),
})

/** "Wachtwoord vergeten": the address, and the page's language for the mail. */
export const forgotInput = z.object({ email, locale: mailLocale })

export const passwordMailInput = z.object({ locale: mailLocale })

/** The code of a link from one of Firebase's mails, as it stands in the link. */
export const mailLinkCode = z.string('required').min(1, 'required').max(2048, 'too_long')

/** Using such a link: its code, and the new password when the link is for choosing one. */
export const mailLinkInput = z.object({ code: mailLinkCode, newPassword: newPassword.optional() })

/** A change to the profile: only what is sent changes. */
export const profileInput = z.object({
  displayName: requiredText(60).optional(),
  // "Standaard anoniem geven": a new purchase of theirs is without their name.
  anonymousDefault: z.boolean('invalid').optional(),
  // "Munt": the currency prices are shown to them in, one of those a price can be typed in.
  currency: z.enum(PRICE_CURRENCIES, 'invalid').optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

const currentPassword = z.string('required').min(1, 'required').max(128, 'too_long')

export const passwordInput = z.object({ currentPassword, newPassword })

/**
 * Another address for the account, and the page's language for the mail that confirms it. The
 * current password comes along for an account that has one.
 */
export const emailChangeInput = z.object({ email, currentPassword: currentPassword.optional(), locale: mailLocale })

/** Deleting the account: the current password, for an account that has one. */
export const accountDeleteInput = z.object({ currentPassword: currentPassword.optional() })

export const listInput = z.object({ title: requiredText(80) })

/** A change to a list: only what is sent changes. An emptied note is cleared. */
export const listPatchInput = z.object({
  title: listInput.shape.title.optional(),
  note: optionalText(1000).optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

/** A new group of wishes on a list: its name, like a list's title. */
export const sectionInput = z.object({ title: listInput.shape.title })

/** A change to a group: its name, or whether it opens folded, or both. Only what is sent changes. */
export const sectionPatchInput = z.object({
  title: sectionInput.shape.title.optional(),
  folded: z.boolean('invalid').optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

// A list's address, as the page holds it. Whether it is the person's own list is the rule's to say.
const listToken = z.string('required').min(1, 'required').max(64, 'too_long')

/** Which of the person's own lists goes into a Secret Santa group: one, or none (null). */
export const santaListInput = z.strictObject({ list: listToken.nullable() })

/** A new Secret Santa group: its name, and the list its maker puts in. */
export const santaInput = z.strictObject({ title: listInput.shape.title, list: listToken.nullable() })

const accountId = z.number('invalid').int('invalid').positive('invalid')

/** Asking an owner of the list to be friends: which one. */
export const friendRequestInput = z.strictObject({ owner: accountId })

/** Which of the person's own lists a friend finds: all of them, as their addresses. */
export const shownListsInput = z.strictObject({
  lists: z.array(z.string('invalid').min(1, 'invalid').max(64, 'too_long'), 'required').max(50, 'too_long'),
})

/** Which of the person's friends find a list: all of them. */
export const shownFriendsInput = z.strictObject({ friends: z.array(accountId, 'required').max(100, 'too_long') })

/**
 * One friend and one list: whether they find it, or that they are invited to co-own it.
 * Exactly one of the two. An invitation can be made here and not taken back: it ends by
 * itself, and the friend has to say yes before anything changes.
 */
export const listFriendInput = z.union([
  z.strictObject({ shown: z.boolean('invalid') }),
  z.strictObject({ invited: z.literal(true, 'invalid') }),
])

/** Where a wish from someone else's list should land: one of the person's lists, or a new one. */
export const targetInput = z.union([
  z.strictObject({ list: z.string('required').min(1, 'required').max(64, 'too_long') }),
  z.strictObject({ newList: listInput.shape.title }),
])

const wishId = z.number('invalid').int('invalid').positive('invalid')

/**
 * The friends something is sent to, by account: with them it reaches each as a notice, without
 * them it is a link to pass on.
 */
const sendTo = z.array(z.number('invalid').int('invalid').positive('invalid'), 'invalid').min(1, 'required').max(20, 'too_long').optional()

/**
 * A link that shares some wishes on the list, or the list itself. Wishes go as copies unless the
 * maker says "linked"; a list is only ever shared together, so it has no mode to choose.
 */
export const inviteInput = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('wishes'),
    mode: z.enum(['linked', 'copy'], 'invalid').default('copy'),
    wishIds: z.array(wishId, 'required').min(1, 'required').max(50, 'too_long'),
    friends: sendTo,
  }),
  z.strictObject({ kind: z.literal('list'), friends: sendTo }),
])

/**
 * Some wishes on a list, for deleting them together: each once, and at most 200, the number of
 * wishes a list can show at a time (MAX_LIVE_WISHES).
 */
export const wishIdsInput = z.strictObject({
  wishIds: z.array(z.number('invalid').int('invalid').positive('invalid'), 'required')
    .min(1, 'required')
    .max(200, 'too_long')
    .refine(ids => new Set(ids).size === ids.length, 'invalid'),
})

/**
 * A list's new order, from an owner's edit mode: the wishes without a group, then the groups in
 * their new order, each with its wishes. Every wish and every group at most once, at most 200
 * wishes in all (MAX_LIVE_WISHES) and 30 groups (MAX_SECTIONS), and something to put in order.
 */
export const listOrderInput = z.strictObject({
  wishIds: z.array(wishId, 'required').max(200, 'too_long'),
  sections: z.array(z.strictObject({
    id: z.number('invalid').int('invalid').positive('invalid'),
    wishIds: z.array(wishId, 'required').max(200, 'too_long'),
  }), 'invalid').max(30, 'too_long').default([]),
})
  .refine(layout => layout.wishIds.length + layout.sections.length > 0, 'required')
  .refine(layout => layout.wishIds.length + layout.sections.reduce((sum, section) => sum + section.wishIds.length, 0) <= 200, 'too_long')
  .refine((layout) => {
    const ids = [...layout.wishIds, ...layout.sections.flatMap(section => section.wishIds)]
    return new Set(ids).size === ids.length
  }, 'invalid')
  .refine(layout => new Set(layout.sections.map(section => section.id)).size === layout.sections.length, 'invalid')

// Deleting a wish or a list may say that whoever bought something there shouldn't keep seeing it
// (shared/utils/kept-for-buyers.ts). Left out, they do, for a while.
const clearForBuyers = z.boolean('invalid').optional()

/** Deleting one wish or one list: nothing to say but that. */
export const deleteInput = z.strictObject({ clearForBuyers })

/** Deleting several wishes of a list together. */
export const wishesDeleteInput = z.strictObject({ ...wishIdsInput.shape, clearForBuyers })

/** Deleting a group: its wishes stay on the list without one, unless `withWishes` takes them off too. */
export const sectionDeleteInput = z.strictObject({ withWishes: z.boolean('invalid').optional(), clearForBuyers })

/**
 * Which of a link's wishes to take: each once, and no more than a link can hold. The ceiling is
 * a refinement because zod's own `max` ends the parse, and the union below then reports no field.
 */
const chosenWishIds = z.array(wishId, 'required')
  .min(1, 'required')
  .refine(ids => ids.length <= 50, 'too_long')
  .refine(ids => new Set(ids).size === ids.length, 'invalid')
  .optional()

const [onList, onNewList] = targetInput.options

/**
 * Accepting a link: wishes need a list to land on, and may name which of them to take (all of
 * them when left out); a link to a list needs nothing, which parses to a null target. The empty
 * shape names every key as never, so `{ newList: ' ' }` still reports the field rather than a
 * union that matched nothing. The reshaping comes after the union for the same reason: inside
 * it, an option with a transform would no longer count as the one that nearly matched.
 */
export const acceptInput = z.union([
  z.strictObject({ ...onList.shape, wishIds: chosenWishIds }),
  z.strictObject({ ...onNewList.shape, wishIds: chosenWishIds }),
  z.strictObject({ list: z.never().optional(), newList: z.never().optional(), wishIds: z.never().optional() }),
]).transform((input): { target: ListTarget | null, wishIds?: number[] } => {
  if ('list' in input && input.list !== undefined) return { target: { list: input.list }, wishIds: input.wishIds }
  if ('newList' in input && input.newList !== undefined) return { target: { newList: input.newList }, wishIds: input.wishIds }
  return { target: null }
})

/**
 * A wish's links, in the owner's order. Every refusal is reported on the list itself and not on
 * the entry, so the page finds it under `urls`, the one field it sent.
 */
const links = z.array(z.string('invalid').trim(), 'invalid').superRefine((list, ctx) => {
  const refuse = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (list.length > MAX_LINKS) return refuse('too_many_links')
  if (list.some(link => link.length > 2000)) return refuse('too_long')
  // http and https only: anything else (javascript:, data:) would run when someone clicks it.
  if (!list.every(isHttpUrl)) return refuse('invalid_url')
  if (new Set(list).size !== list.length) refuse('duplicate_link')
})

/**
 * What a wish costs, in the smallest unit of its currency. Whatever is wrong with it is reported
 * on the price itself, the one field the page sent.
 */
const priceShape = z.strictObject({
  cents: z.number().int().min(0).max(PRICE_MAX_CENTS),
  currency: z.string().refine(isCurrency),
})
const priceOr = <Empty extends null | never>(allowNull: boolean) => z.unknown().transform((value, ctx) => {
  if (allowNull && value === null) return null as Empty
  const given = priceShape.safeParse(value)
  if (given.success) return given.data
  ctx.addIssue({ code: 'custom', message: 'invalid_price' })
  return z.NEVER
})
const price = priceOr<never>(false)

const wishFields = {
  // A code of its own: its sentence says where the rest of the text can go, the description.
  title: z.string('required').trim().min(1, 'required').max(WISH_TITLE_MAX, 'title_too_long'),
  description: optionalText(2000),
  urls: links,
  // null means unlimited
  quantity: amount.nullable(),
}

/**
 * A new wish. Only the title is needed; an absent amount means one. `section` is the group it
 * goes into on the list; left out, it goes into none. `titleFromLink` says the title is the
 * shop's name of a link that was pasted alone (shared/utils/wish-text.ts): the page of the first
 * link may put the product's name in its place.
 */
export const wishInput = z.object({
  title: wishFields.title,
  description: wishFields.description.default(null),
  urls: wishFields.urls.default([]),
  quantity: wishFields.quantity.default(1),
  section: z.number('invalid').int('invalid').positive('invalid').optional(),
  titleFromLink: z.boolean('invalid').optional(),
})

/**
 * A change to a wish: only the fields that are sent change. Nothing has a default, or a change
 * to the title alone would reset the amount, the text and the links. `urls` replaces the whole
 * list; an empty one clears it.
 */
export const wishPatchInput = z.object({
  title: wishFields.title.optional(),
  description: wishFields.description.optional(),
  urls: wishFields.urls.optional(),
  quantity: wishFields.quantity.optional(),
  // null takes the price off; where the wish has a link, the link's own price comes back.
  price: priceOr<null>(true).optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

const link = z.string('invalid').trim().max(2000, 'too_long').refine(isHttpUrl, 'invalid_url')

/** What is pasted to import from: a shop's wishlist link, or links of products. */
export const importReadInput = z.strictObject({ text: z.string('required').trim().min(1, 'required').max(16000, 'too_long') })

/**
 * The wishes chosen from what an import found, in the order they go on the list. Each becomes a
 * wish with that one link; `image` is the picture the shop's list showed, for the server to fetch,
 * and `price` what the product's page said it costs.
 */
export const importInput = z.strictObject({
  items: z.array(z.strictObject({ title: wishFields.title, url: link, image: link.optional(), price: price.optional() }), 'required')
    .min(1, 'required')
    .max(IMPORT_MAX, 'too_long'),
})

/** How many this person is getting, and, when given, whether the other buyers see their name. */
export const purchaseInput = z.object({ quantity: amount, anonymous: z.boolean('invalid').optional() })

export const noteInput = z.object({ body: requiredText(1000) })

/**
 * A message on a list. `thread` is the conversation an owner answers in; someone who writes to
 * the owners has one conversation and names none.
 */
export const messageInput = z.strictObject({
  body: requiredText(1000),
  thread: z.string('invalid').regex(/^[0-9a-f-]{36}$/, 'invalid').optional(),
})

/** The notices "Alles wissen" removes: the ones the page shows, by id. */
export const noticeIdsInput = z.strictObject({
  ids: z.array(z.string('invalid').min(1, 'invalid').max(64, 'too_long'), 'required').min(1, 'required').max(500, 'too_long'),
})

export type WishInput = z.infer<typeof wishInput>
export type SectionInput = z.infer<typeof sectionInput>
export type SectionPatchInput = z.infer<typeof sectionPatchInput>
export type SectionDeleteInput = z.infer<typeof sectionDeleteInput>
export type WishPatchInput = z.infer<typeof wishPatchInput>
export type ImportInput = z.infer<typeof importInput>
export type ListTarget = z.infer<typeof targetInput>
export type InviteInput = z.infer<typeof inviteInput>

/** The first error code per field, e.g. `{ title: 'required' }`. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of error.issues) {
    const name = issue.path.join('.')
    fields[name] ??= /^[a-z_]+$/.test(issue.message) ? issue.message : 'invalid'
  }
  return fields
}
