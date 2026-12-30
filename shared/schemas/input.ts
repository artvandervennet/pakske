import { z } from 'zod'
import { isDay } from '../utils/day'
import { isCurrency, PRICE_MAX_CENTS } from '../utils/price'
import { MAX_LINKS, PRICE_CURRENCIES, WISH_TITLE_MAX } from '../utils/wish-edit'
import { GIFT_NOTE_MAX } from '../utils/deadlines'
import { IMPORT_MAX } from '../utils/wish-import'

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

export const mailLocale = z.enum(['nl', 'en']).default('nl')

export const registerInput = z.object({
  email,
  displayName: requiredText(60),
  password: newPassword,
  locale: mailLocale,
  // Off unless someone ticks it themselves.
  holidayMail: z.boolean('invalid').default(false),
})

export const loginInput = z.object({
  email: z.string('required').trim().toLowerCase().min(1, 'required').max(254, 'too_long'),
  password: z.string('required').min(1, 'required').max(128, 'too_long'),
  locale: z.enum(['nl', 'en']).optional().catch(undefined),
})

export const followInput = z.object({ locale: mailLocale })

export const forgotInput = z.object({ email, locale: mailLocale })

export const passwordMailInput = z.object({ locale: mailLocale })

export const mailLinkCode = z.string('required').min(1, 'required').max(2048, 'too_long')

export const mailLinkInput = z.object({ code: mailLinkCode, newPassword: newPassword.optional() })

export const profileInput = z.object({
  displayName: requiredText(60).optional(),
  anonymousDefault: z.boolean('invalid').optional(),
  currency: z.enum(PRICE_CURRENCIES, 'invalid').optional(),
  holidayMail: z.boolean('invalid').optional(),
  noticeMail: z.boolean('invalid').optional(),
  locale: z.enum(['nl', 'en'], 'invalid').optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

const currentPassword = z.string('required').min(1, 'required').max(128, 'too_long')

export const passwordInput = z.object({ currentPassword, newPassword })

export const emailChangeInput = z.object({ email, currentPassword: currentPassword.optional(), locale: mailLocale })

export const accountDeleteInput = z.object({ currentPassword: currentPassword.optional() })

export const listInput = z.object({ title: requiredText(80) })

export const listPatchInput = z.object({
  title: listInput.shape.title.optional(),
  note: optionalText(1000).optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

export const sectionInput = z.object({ title: listInput.shape.title })

export const sectionPatchInput = z.object({
  title: sectionInput.shape.title.optional(),
  folded: z.boolean('invalid').optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

const listToken = z.string('required').min(1, 'required').max(64, 'too_long')

export const santaListInput = z.strictObject({ list: listToken.nullable() })

export const santaInput = z.strictObject({ title: listInput.shape.title, list: listToken.nullable() })

const accountId = z.number('invalid').int('invalid').positive('invalid')

export const friendRequestInput = z.strictObject({ owner: accountId })

export const shownListsInput = z.strictObject({
  lists: z.array(z.string('invalid').min(1, 'invalid').max(64, 'too_long'), 'required').max(50, 'too_long'),
})

export const shownFriendsInput = z.strictObject({ friends: z.array(accountId, 'required').max(100, 'too_long') })

export const listFriendInput = z.union([
  z.strictObject({ shown: z.boolean('invalid') }),
  z.strictObject({ invited: z.literal(true, 'invalid') }),
])

export const targetInput = z.union([
  z.strictObject({ list: z.string('required').min(1, 'required').max(64, 'too_long') }),
  z.strictObject({ newList: listInput.shape.title }),
])

const wishId = z.number('invalid').int('invalid').positive('invalid')

const sendTo = z.array(z.number('invalid').int('invalid').positive('invalid'), 'invalid').min(1, 'required').max(20, 'too_long').optional()

export const inviteInput = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('wishes'),
    mode: z.enum(['linked', 'copy'], 'invalid').default('copy'),
    wishIds: z.array(wishId, 'required').min(1, 'required').max(50, 'too_long'),
    hidden: z.boolean('invalid').optional(),
    friends: sendTo,
  }),
  z.strictObject({ kind: z.literal('list'), friends: sendTo }),
])

export const wishIdsInput = z.strictObject({
  wishIds: z.array(z.number('invalid').int('invalid').positive('invalid'), 'required')
    .min(1, 'required')
    .max(200, 'too_long')
    .refine(ids => new Set(ids).size === ids.length, 'invalid'),
})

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

const clearForBuyers = z.boolean('invalid').optional()

export const deleteInput = z.strictObject({ clearForBuyers })

export const wishesDeleteInput = z.strictObject({ ...wishIdsInput.shape, clearForBuyers })

export const sectionDeleteInput = z.strictObject({ withWishes: z.boolean('invalid').optional(), clearForBuyers })

// A refinement and not `max`: zod's `max` ends the parse, and the union below then reports no field.
const chosenWishIds = z.array(wishId, 'required')
  .min(1, 'required')
  .refine(ids => ids.length <= 50, 'too_long')
  .refine(ids => new Set(ids).size === ids.length, 'invalid')
  .optional()

const [onList, onNewList] = targetInput.options

const targetOf = (input: { list: string } | { newList: string }): ListTarget => 'list' in input ? { list: input.list } : { newList: input.newList }

const hidden = z.boolean('invalid').default(false)

export const linkInput = z.union([
  z.strictObject({ ...onList.shape, hidden }),
  z.strictObject({ ...onNewList.shape, hidden }),
]).transform(input => ({ target: targetOf(input), hidden: input.hidden }))

const placed = { wishIds: wishIdsInput.shape.wishIds, shown: z.boolean('invalid') }

export const placeInput = z.union([
  z.strictObject({ ...onList.shape, ...placed }),
  z.strictObject({ ...onNewList.shape, ...placed }),
]).transform(input => ({ target: targetOf(input), wishIds: input.wishIds, shown: input.shown }))

export const listsShownInput = z.strictObject({ shown: z.boolean('invalid') })

// The empty shape names every key as never, and the reshaping comes after the union, so a bad field is still reported rather than a union that matched nothing.
export const acceptInput = z.union([
  z.strictObject({ ...onList.shape, wishIds: chosenWishIds }),
  z.strictObject({ ...onNewList.shape, wishIds: chosenWishIds }),
  z.strictObject({ list: z.never().optional(), newList: z.never().optional(), wishIds: z.never().optional() }),
]).transform((input): { target: ListTarget | null, wishIds?: number[] } => {
  if ('list' in input && input.list !== undefined) return { target: { list: input.list }, wishIds: input.wishIds }
  if ('newList' in input && input.newList !== undefined) return { target: { newList: input.newList }, wishIds: input.wishIds }
  return { target: null }
})

// Every refusal goes on the list itself, not the entry, so the page finds it under `urls`.
const links = z.array(z.string('invalid').trim(), 'invalid').superRefine((list, ctx) => {
  const refuse = (message: string) => ctx.addIssue({ code: 'custom', message })
  if (list.length > MAX_LINKS) return refuse('too_many_links')
  if (list.some(link => link.length > 2000)) return refuse('too_long')
  // http and https only: anything else (javascript:, data:) would run when someone clicks it.
  if (!list.every(isHttpUrl)) return refuse('invalid_url')
  if (new Set(list).size !== list.length) refuse('duplicate_link')
})

// Whatever is wrong is reported on the price itself, the one field the page sent.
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
  title: z.string('required').trim().min(1, 'required').max(WISH_TITLE_MAX, 'title_too_long'),
  description: optionalText(2000),
  urls: links,
  quantity: amount.nullable(),
}

export const wishInput = z.object({
  title: wishFields.title,
  description: wishFields.description.default(null),
  urls: wishFields.urls.default([]),
  quantity: wishFields.quantity.default(1),
  section: z.number('invalid').int('invalid').positive('invalid').optional(),
  titleFromLink: z.boolean('invalid').optional(),
})

// Nothing has a default, or a change to the title alone would reset the amount, the text and the links.
export const wishPatchInput = z.object({
  title: wishFields.title.optional(),
  description: wishFields.description.optional(),
  urls: wishFields.urls.optional(),
  quantity: wishFields.quantity.optional(),
  price: priceOr<null>(true).optional(),
  hideOwners: z.boolean('invalid').optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

// Always a number: an idea says how many someone thinks of giving, and "no limit" isn't one.
export const ideaInput = z.strictObject({
  title: wishFields.title,
  description: wishFields.description.default(null),
  urls: wishFields.urls.default([]),
  quantity: amount.default(1),
  titleFromLink: z.boolean('invalid').optional(),
})

export const ideaPatchInput = z.strictObject({
  title: wishFields.title.optional(),
  description: wishFields.description.optional(),
  urls: wishFields.urls.optional(),
  quantity: amount.optional(),
  price: priceOr<null>(true).optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

export const ideaGivingInput = z.strictObject({ giving: z.boolean('invalid') })

const link = z.string('invalid').trim().max(2000, 'too_long').refine(isHttpUrl, 'invalid_url')

export const importReadInput = z.strictObject({ text: z.string('required').trim().min(1, 'required').max(16000, 'too_long') })

export const importInput = z.strictObject({
  items: z.array(z.strictObject({ title: wishFields.title, url: link, image: link.optional(), price: price.optional() }), 'required')
    .min(1, 'required')
    .max(IMPORT_MAX, 'too_long'),
})

const day = z.string('invalid').refine(isDay, 'invalid')

export const purchaseInput = z.object({ quantity: amount, anonymous: z.boolean('invalid').optional(), giveOn: day.nullable().optional() })

export const receivedCountInput = z.strictObject({ quantity: z.number('invalid_amount').int('invalid_amount').min(0, 'invalid_amount').max(999, 'invalid_amount') })

export const receivedInput = z.strictObject({
  title: requiredText(WISH_TITLE_MAX),
  from: optionalText(60),
  receivedOn: day.nullable().default(null),
  useBy: day.nullable().default(null),
  note: optionalText(GIFT_NOTE_MAX),
})

// Nothing has a default: a change to one field leaves the others.
export const receivedPatchInput = z.strictObject({
  quantity: z.number('invalid_amount').int('invalid_amount').min(1, 'invalid_amount').max(999, 'invalid_amount').optional(),
  from: optionalText(60).optional(),
  receivedOn: day.nullable().optional(),
  useBy: day.nullable().optional(),
  used: z.boolean('invalid').optional(),
  note: optionalText(GIFT_NOTE_MAX).optional(),
}).refine(change => Object.values(change).some(value => value !== undefined), 'required')

export const inHandInput = z.strictObject({ inHand: z.boolean('invalid') })

export const ownGiftInput = z.strictObject({
  title: requiredText(WISH_TITLE_MAX),
  forName: requiredText(60),
  inHand: z.boolean('invalid').default(true),
})

export const toFindNameInput = z.strictObject({ name: requiredText(60) })

export const noteInput = z.object({ body: requiredText(1000) })

export const messageInput = z.strictObject({
  body: requiredText(1000),
  thread: z.string('invalid').regex(/^[0-9a-f-]{36}$/, 'invalid').optional(),
})

export const messageEditInput = z.strictObject({ body: requiredText(1000) })

export const noticeIdsInput = z.strictObject({
  ids: z.array(z.string('invalid').min(1, 'invalid').max(64, 'too_long'), 'required').min(1, 'required').max(500, 'too_long'),
})

export type IdeaInput = z.infer<typeof ideaInput>
export type IdeaPatchInput = z.infer<typeof ideaPatchInput>
export type WishInput = z.infer<typeof wishInput>
export type SectionInput = z.infer<typeof sectionInput>
export type SectionPatchInput = z.infer<typeof sectionPatchInput>
export type SectionDeleteInput = z.infer<typeof sectionDeleteInput>
export type WishPatchInput = z.infer<typeof wishPatchInput>
export type ImportInput = z.infer<typeof importInput>
export type ReceivedInput = z.infer<typeof receivedInput>
export type ReceivedPatchInput = z.infer<typeof receivedPatchInput>
export type ListTarget = z.infer<typeof targetInput>
export type InviteInput = z.infer<typeof inviteInput>

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of error.issues) {
    const name = issue.path.join('.')
    fields[name] ??= /^[a-z_]+$/.test(issue.message) ? issue.message : 'invalid'
  }
  return fields
}
