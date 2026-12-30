import { sql } from 'drizzle-orm'
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

const createdAt = () => integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date())
const updatedAt = () => integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date())
const addedAt = () => integer('added_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date())

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  firebaseUid: text('firebase_uid').unique(),
  passwordHash: text('password_hash'),
  googleSub: text('google_sub').unique(),
  anonymousDefault: integer('anonymous_default', { mode: 'boolean' }).notNull().default(false),
  currency: text('currency').notNull().default('EUR'),
  imageFile: text('image_file'),
  // The language of the mails the site sends itself.
  locale: text('locale', { enum: ['nl', 'en'] }).notNull().default('nl'),
  // Registering checks no address, so this stays NULL until a link in a mail was followed.
  emailConfirmedAt: integer('email_confirmed_at', { mode: 'timestamp_ms' }),
  // The yearly reminder. 'before' is an account from before the site sent mails: it gets the
  // reminder without having asked, and without a confirmed address.
  holidayMail: text('holiday_mail', { enum: ['off', 'on', 'before'] }).notNull().default('off'),
  // The day the last reminder went out (`2027-11-01`).
  holidayMailedOn: text('holiday_mailed_on'),
  // The newest version someone knows of who wants a mail about each. NULL: they don't.
  changelogMailedTo: text('changelog_mailed_to'),
  changelogMailedOn: text('changelog_mailed_on'),
  // One mail in the evening with the notices nobody read yet.
  noticeMail: integer('notice_mail', { mode: 'boolean' }).notNull().default(true),
  noticesMailedOn: text('notices_mailed_on'),
  createdAt: createdAt(),
})

export const lists = sqliteTable('lists', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // The link is the access: random and unguessable, never derived from the id.
  token: text('token').notNull().unique(),
  title: text('title').notNull(),
  note: text('note'),
  createdAt: createdAt(),
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
})

export const listOldTokens = sqliteTable('list_old_tokens', {
  token: text('token').primaryKey(),
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  replacedAt: integer('replaced_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
}, t => [
  index('list_old_tokens_list_idx').on(t.listId),
])

export const listSections = sqliteTable('list_sections', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  position: integer('position').notNull().default(0),
  folded: integer('folded', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
}, t => [index('list_sections_list_idx').on(t.listId)])

export const listOwners = sqliteTable('list_owners', {
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  addedAt: addedAt(),
}, t => [
  primaryKey({ columns: [t.listId, t.userId] }),
  index('list_owners_user_idx').on(t.userId),
])

export const wishes = sqliteTable('wishes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  description: text('description'),
  urls: text('urls', { mode: 'json' }).$type<string[]>(),
  imageFile: text('image_file'),
  imageFromLink: integer('image_from_link', { mode: 'boolean' }).notNull().default(false),
  // NULL means unlimited.
  quantity: integer('quantity').default(1),
  // Both set or both NULL. A check here would make the migration rebuild the table every other table points at.
  priceCents: integer('price_cents'),
  priceCurrency: text('price_currency'),
  priceFromLink: integer('price_from_link', { mode: 'boolean' }).notNull().default(false),
  // Only the owners are then told who shares the wish.
  hideOwners: integer('hide_owners', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: integer('deleted_at', { mode: 'timestamp_ms' }),
}, t => [
  check('wishes_quantity_check', sql`${t.quantity} IS NULL OR ${t.quantity} >= 1`),
])

export const wishOwners = sqliteTable('wish_owners', {
  wishId: integer('wish_id').notNull().references(() => wishes.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  addedAt: addedAt(),
}, t => [
  primaryKey({ columns: [t.wishId, t.userId] }),
  index('wish_owners_user_idx').on(t.userId),
])

export const listWishes = sqliteTable('list_wishes', {
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  wishId: integer('wish_id').notNull().references(() => wishes.id, { onDelete: 'cascade' }),
  addedAt: addedAt(),
  joinOrder: integer('join_order').notNull().default(0),
  removedAt: integer('removed_at', { mode: 'timestamp_ms' }),
  clearedAt: integer('cleared_at', { mode: 'timestamp_ms' }),
  position: integer('position').notNull().default(0),
  sectionId: integer('section_id').references(() => listSections.id, { onDelete: 'set null' }),
  // Two lists name each other on a wish only when both placements have this.
  namesLists: integer('names_lists', { mode: 'boolean' }).notNull().default(false),
}, t => [
  primaryKey({ columns: [t.listId, t.wishId] }),
  index('list_wishes_wish_idx').on(t.wishId),
])

export const purchases = sqliteTable('purchases', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  wishId: integer('wish_id').notNull().references(() => wishes.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  quantity: integer('quantity').notNull(),
  anonymous: integer('anonymous', { mode: 'boolean' }).notNull().default(false),
  // The buyer's own mark that they have it at home. Only their home page reads it.
  inHand: integer('in_hand', { mode: 'boolean' }).notNull().default(false),
  // The day the buyer says they give it (`2026-12-24`). From the day after, the owners see it.
  giveOn: text('give_on'),
  // How many of `quantity` the owners were shown, so nothing is shown to them twice.
  givenQuantity: integer('given_quantity').notNull().default(0),
  // When the buyer was told that the wish is off the list. NULL again once it is back on one.
  goneToldAt: integer('gone_told_at', { mode: 'timestamp_ms' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t => [
  uniqueIndex('purchases_wish_user_idx').on(t.wishId, t.userId),
  index('purchases_give_on_idx').on(t.giveOn),
  check('purchases_quantity_check', sql`${t.quantity} >= 1`),
])

// What someone got: a wish of theirs that they checked off, one whose giver's day has passed, or
// something that was on no list. It outlives the wish. Who gave it is an account, whose name goes
// with it, or a name they typed.
export const received = sqliteTable('received', {
  // Random, like note ids, so the numbers don't say what the other owners of a wish got.
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  wishId: integer('wish_id').references(() => wishes.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  fromUserId: integer('from_user_id').references(() => users.id, { onDelete: 'set null' }),
  fromName: text('from_name'),
  quantity: integer('quantity').notNull().default(1),
  // Days, not moments: `2026-12-24`. NULL is a day nobody wrote down.
  receivedOn: text('received_on'),
  useBy: text('use_by'),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
  // The person's own words about it, such as what they bought with the money.
  note: text('note'),
  // The last day to use it that needs no reminder any more: another day gets one again.
  remindedFor: text('reminded_for'),
  // Set once the giver's day accounts for this row, so a second giver doesn't.
  byDate: integer('by_date', { mode: 'boolean' }).notNull().default(false),
  // The same gift at each owner of a joint wish has the same one, so a change reaches them all.
  twin: text('twin').$defaultFn(() => crypto.randomUUID()),
  createdAt: createdAt(),
}, t => [
  index('received_user_idx').on(t.userId),
  index('received_wish_idx').on(t.wishId),
  check('received_quantity_check', sql`${t.quantity} >= 1`),
])

// What someone gives that is on no list, written down for themselves. The name is words, not an
// account: the person it is for may have none, and is never told.
export const ownGifts = sqliteTable('own_gifts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  forName: text('for_name').notNull(),
  inHand: integer('in_hand', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
}, t => [
  index('own_gifts_user_idx').on(t.userId),
])

// What someone thinks of giving, written on someone else's list. Only ever read for `userId`:
// not for the list's owners, not for anyone else who opens the list. It is no wish, so nothing
// that reads or counts wishes comes across it.
export const ideas = sqliteTable('ideas', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  description: text('description'),
  urls: text('urls', { mode: 'json' }).$type<string[]>(),
  // Never sent as an address under /uploads: `server/domain/ideas.ts` says why.
  imageFile: text('image_file'),
  imageFromLink: integer('image_from_link', { mode: 'boolean' }).notNull().default(false),
  quantity: integer('quantity').notNull().default(1),
  priceCents: integer('price_cents'),
  priceCurrency: text('price_currency'),
  priceFromLink: integer('price_from_link', { mode: 'boolean' }).notNull().default(false),
  giving: integer('giving', { mode: 'boolean' }).notNull().default(false),
  inHand: integer('in_hand', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, t => [
  index('ideas_user_list_idx').on(t.userId, t.listId),
  index('ideas_list_idx').on(t.listId),
  index('ideas_image_idx').on(t.imageFile),
  check('ideas_quantity_check', sql`${t.quantity} >= 1`),
])

// The names someone added of people they still look for a present for. Words, like the name
// on a gift they wrote down: never matched to an account.
export const toFindNames = sqliteTable('to_find_names', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt: createdAt(),
}, t => [
  index('to_find_names_user_idx').on(t.userId),
])

// People with a list on someone's page whom that person took off what is left to find. Only
// ever read for `userId`: the person taken off is never told.
export const toFindSkips = sqliteTable('to_find_skips', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  personId: integer('person_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, t => [
  primaryKey({ columns: [t.userId, t.personId] }),
  index('to_find_skips_person_idx').on(t.personId),
])

export const notes = sqliteTable('notes', {
  // Random, not sequential: a gap in a sequence would tell an owner that notes were written
  // somewhere they can't look.
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  wishId: integer('wish_id').notNull().references(() => wishes.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  body: text('body').notNull(),
  createdAt: createdAt(),
  editedAt: integer('edited_at', { mode: 'timestamp_ms' }),
}, t => [
  index('notes_wish_idx').on(t.wishId),
])

export const listVisits = sqliteTable('list_visits', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  openedAt: integer('opened_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
}, t => [
  primaryKey({ columns: [t.userId, t.listId] }),
])

// Who gets a mail about new wishes on someone else's list. Only ever read for `userId`: the
// owners are never told that anyone does, or how many.
export const listFollows = sqliteTable('list_follows', {
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  // Wishes that came onto the list up to here are in a notice, or were there before.
  toldUntil: integer('mailed_until', { mode: 'timestamp_ms' }).notNull(),
  createdAt: createdAt(),
}, t => [
  primaryKey({ columns: [t.userId, t.listId] }),
  index('list_follows_list_idx').on(t.listId),
])

export const invites = sqliteTable('invites', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  token: text('token').notNull().unique(),
  kind: text('kind', { enum: ['wishes', 'list'] }).notNull(),
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  createdBy: integer('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  mode: text('mode', { enum: ['linked', 'copy'] }).notNull().default('linked'),
  hideOwners: integer('hide_owners', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
  sentTo: integer('sent_to').references(() => users.id, { onDelete: 'cascade' }),
  // The row stays, and gives nothing, so its sender can't see the friend said no.
  declinedAt: integer('declined_at', { mode: 'timestamp_ms' }),
}, t => [
  index('invites_sent_to_idx').on(t.sentTo),
])

export const inviteUses = sqliteTable('invite_uses', {
  inviteId: integer('invite_id').notNull().references(() => invites.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
}, t => [
  primaryKey({ columns: [t.inviteId, t.userId] }),
])

export const inviteWishes = sqliteTable('invite_wishes', {
  inviteId: integer('invite_id').notNull().references(() => invites.id, { onDelete: 'cascade' }),
  wishId: integer('wish_id').notNull().references(() => wishes.id, { onDelete: 'cascade' }),
}, t => [
  primaryKey({ columns: [t.inviteId, t.wishId] }),
])

export const wishLinks = sqliteTable('wish_links', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  wishId: integer('wish_id').notNull().references(() => wishes.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, t => [
  uniqueIndex('wish_links_wish_user_idx').on(t.wishId, t.userId),
])

export const linkChanges = sqliteTable('link_changes', {
  linkId: integer('link_id').notNull().references(() => wishLinks.id, { onDelete: 'cascade' }),
  field: text('field').notNull(),
  before: text('before').notNull(),
}, t => [
  primaryKey({ columns: [t.linkId, t.field] }),
])

export const friendships = sqliteTable('friendships', {
  userLow: integer('user_low').notNull().references(() => users.id, { onDelete: 'cascade' }),
  userHigh: integer('user_high').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
}, t => [
  primaryKey({ columns: [t.userLow, t.userHigh] }),
  index('friendships_high_idx').on(t.userHigh),
  check('friendships_order_check', sql`${t.userLow} < ${t.userHigh}`),
])

// A declined request stays, so the sender can't tell it from a waiting one and can't ask again.
export const friendRequests = sqliteTable('friend_requests', {
  // Random, like note ids: the numbers say nothing about other people's requests.
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  fromUser: integer('from_user').notNull().references(() => users.id, { onDelete: 'cascade' }),
  toUser: integer('to_user').notNull().references(() => users.id, { onDelete: 'cascade' }),
  listId: integer('list_id').references(() => lists.id, { onDelete: 'set null' }),
  status: text('status', { enum: ['pending', 'declined'] }).notNull().default('pending'),
  hidden: integer('hidden', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
  seenAt: integer('seen_at', { mode: 'timestamp_ms' }),
  mailedAt: integer('mailed_at', { mode: 'timestamp_ms' }),
}, t => [
  uniqueIndex('friend_requests_pair_idx').on(t.fromUser, t.toUser),
  index('friend_requests_to_idx').on(t.toUser),
])

export const friendLinks = sqliteTable('friend_links', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  token: text('token').notNull().unique(),
  createdBy: integer('created_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
  usedAt: integer('used_at', { mode: 'timestamp_ms' }),
  expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
}, t => [
  index('friend_links_maker_idx').on(t.createdBy),
])

// Not a key: the list opens for anyone who has its link, tick or no tick.
export const listFriends = sqliteTable('list_friends', {
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  shownBy: integer('shown_by').notNull().references(() => users.id, { onDelete: 'cascade' }),
  addedAt: addedAt(),
  hiddenAt: integer('hidden_at', { mode: 'timestamp_ms' }),
}, t => [
  primaryKey({ columns: [t.listId, t.userId, t.shownBy] }),
  index('list_friends_user_idx').on(t.userId),
])

export const santaGroups = sqliteTable('santa_groups', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  token: text('token').notNull().unique(),
  title: text('title').notNull(),
  createdAt: createdAt(),
  drawnAt: integer('drawn_at', { mode: 'timestamp_ms' }),
})

export const santaMembers = sqliteTable('santa_members', {
  groupId: integer('group_id').notNull().references(() => santaGroups.id, { onDelete: 'cascade' }),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  listId: integer('list_id').references(() => lists.id, { onDelete: 'set null' }),
  // Only ever read for the member themselves: nobody else is told, the organiser included.
  givesTo: integer('gives_to').references(() => users.id, { onDelete: 'set null' }),
  joinedAt: integer('joined_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
}, t => [
  primaryKey({ columns: [t.groupId, t.userId] }),
  index('santa_members_user_idx').on(t.userId),
])

// The owners are sent the conversation's random id and its words, never `userId` (server/domain/messages.ts).
export const listThreads = sqliteTable('list_threads', {
  // Random, like note ids: the only handle an owner gets on who wrote says nothing about them.
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  listId: integer('list_id').notNull().references(() => lists.id, { onDelete: 'cascade' }),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
}, t => [
  uniqueIndex('list_threads_list_user_idx').on(t.listId, t.userId),
])

export const listMessages = sqliteTable('list_messages', {
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  threadId: text('thread_id').notNull().references(() => listThreads.id, { onDelete: 'cascade' }),
  fromOwner: integer('from_owner', { mode: 'boolean' }).notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
  body: text('body').notNull(),
  createdAt: createdAt(),
  editedAt: integer('edited_at', { mode: 'timestamp_ms' }),
}, t => [
  index('list_messages_thread_idx').on(t.threadId),
])

export const notices = sqliteTable('notices', {
  // Random, like note ids, so the numbers say nothing about notices for other people.
  id: text('id').primaryKey().$defaultFn(() => crypto.randomUUID()),
  userId: integer('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),
  actorId: integer('actor_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  more: integer('more').notNull().default(0),
  wishId: integer('wish_id').references(() => wishes.id, { onDelete: 'cascade' }),
  listId: integer('list_id').references(() => lists.id, { onDelete: 'cascade' }),
  inviteId: integer('invite_id').references(() => invites.id, { onDelete: 'cascade' }),
  santaGroupId: integer('santa_group_id').references(() => santaGroups.id, { onDelete: 'cascade' }),
  receivedId: text('received_id').references(() => received.id, { onDelete: 'cascade' }),
  createdAt: createdAt(),
  seenAt: integer('seen_at', { mode: 'timestamp_ms' }),
  mailedAt: integer('mailed_at', { mode: 'timestamp_ms' }),
}, t => [
  index('notices_user_idx').on(t.userId),
])

/** The new wishes a `wishes_added` notice is about. Which of them it shows is decided when it is read. */
export const noticeWishes = sqliteTable('notice_wishes', {
  noticeId: text('notice_id').notNull().references(() => notices.id, { onDelete: 'cascade' }),
  wishId: integer('wish_id').notNull().references(() => wishes.id, { onDelete: 'cascade' }),
}, t => [
  primaryKey({ columns: [t.noticeId, t.wishId] }),
  index('notice_wishes_wish_idx').on(t.wishId),
])
