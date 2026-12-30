# Who sees what

The server decides this per wish, not per list. A wish's owners are in `wish_owners`: the owners of every list that shows it now. Someone else's list can hold a wish they share with you, so that page shows you that row as an owner and the others as a buyer.

| | The wish | Who bought how many | Notes |
| --- | --- | --- | --- |
| Visitor, not logged in | yes | no | no |
| An owner of the wish | yes | no, except as in [What an owner got](#what-an-owner-got) | no |
| Anyone else who is logged in | yes | yes, with names | yes |

`getListView` in `server/domain/list-view.ts` builds a list for one viewer. It splits the wishes into the ones the viewer owns and the rest, and builds each kind with different code:

- A visitor gets the wishes from `server/domain/public-wishes.ts`. That file only reads wishes and the list they are on.
- An owner gets the same wishes and what they got of each themselves (`received`). The purchases table is read for the viewer's own rows only: someone who ticked a wish before it was theirs as well still gives it, and can withdraw that in the opened wish.
- Anyone who owns neither the wish nor the list gets every purchase with name and number ("someone else" instead of the name when that buyer chose to give anonymously; the name never leaves the server), the notes, and the wishes that left the list after someone bought them. A note whose writer deleted their account stays, also as "someone else": the note no longer points at an account.

A list whose only owner deletes their account is deleted with it, as if they had deleted it themselves (see below). A list from before that was so can still be live with no owners, until the daily purge deletes it: everyone who is logged in is a buyer on it, and nobody gets an owner's row, unless they share one of its wishes through a list of their own.

Every viewer sees who else a wish belongs to: a row on Art's list that he shares with Lotte says "with Lotte". An owner also sees the other owners in the opened wish, under "Shared with".

An owner can keep that to the owners. `wishes.hide_owners` is one switch for the whole wish, which any of its owners can turn. While it is on, `getListView` sends visitors and buyers no names, and the home page puts what someone gives under the owners of the list they opened and nobody else. The owners still see each other. Linking in secret, by button or by link, turns it on; linking openly never turns it off. It goes off when the wish is back to one owner.

One wish can also be on several lists of the same person. `list_wishes.names_lists` says whether those lists name each other ("also on Sinterklaas", without a link). Two lists do so only when the wish has it on both and the lists share an owner, so a wish shared with Lotte never names Lotte's other lists on Art's page. Placing the wish or turning the switch sets it on that person's own lists only: someone else can't reveal them. A co-owner who isn't an owner of the second list isn't told of it, also not by the question before a delete (`alsoElsewhere`). Putting a wish in secret on a second list turns `hide_owners` on too when one of the lists has an owner the other doesn't, or the row would say "with" that person and give the other list away.

What secrecy does not cover:

- Buyers of both lists share the purchases and notes, or a present would be bought twice. So someone on Lotte's list can read the name of a buyer who only knows Art, or a note that mentions Art.
- Someone with both links can work it out: the wish has the same name, picture and number, and a tick on one list shows on the other.
- Someone who drew Lotte gives a wish she shares in secret without their name by default (`drewAnOwnerOf`), which hints at the link to that person alone. Leaving that out would let others read the draw.

A wish with several owners:

- Each owner sees only what they checked off themselves. When Lotte checks off the board game she shares with Art, Art's page doesn't change. A gift whose day has passed appears for every owner.
- Buyers see one shared state. Mom buying through Art's list and Sis buying through Lotte's list see the same total, the same names and the same notes.
- A wish taken off a list stays on that list for the people who have a purchase on it, marked "Taken off the list", and for nobody else: someone who bought none of it no longer gets it, whoever else did. A buyer can lower or withdraw their own purchase there and write notes, but not buy more; once they withdraw it the wish is gone for them too. Thirty days after it left the list it is gone for them anyway (`keptForBuyers` in `shared/utils/kept-for-buyers.ts`), so a list someone tidies up after a birthday is a clean page again for the people who gave. The owner who deletes a wish or a list can skip those thirty days: every question that deletes says so and has a switch, "Gone for everyone right away" (`KeptForBuyers.vue`), which sends `clearForBuyers` with the delete and sets `list_wishes.cleared_at`. The question reads the same whether or not anyone bought anything, and the answer to the delete does too. Either way the purchase stays in the database and nobody is shown it. The same goes for the wishes of a deleted list, counted from the day it was deleted. The list's owners and the wish's owners never get that row.
- Someone who stops owning a wish (by taking it off their list, leaving a list, being removed from one or being unlinked) is a buyer of it again wherever they can still open a list that shows it, and sees its purchases and notes there.

Friends change nothing on a list. A friend who opens a list is a buyer like anyone who has its link, unless they own a wish there. Switching a list on for a friend only puts it on their Lists page. `getListView` knows nothing about friends; the list's route adds who the viewer may ask to be friends beside it. `server/domain/friends.ts` reads neither purchases nor notes, and a test reads its source to keep it that way.

What friends see of each other: a name, a profile picture, the lists switched on for them, and which of each other's lists they have. The picture goes to friends only; a list never carries its owners' pictures. Nobody sees who anyone else's friends are, on any page or in any answer. An owner never learns who opened their list, with one exception, between friends: a friend who opened the list by its link reads to its owner as having it, the same as one it was switched on for (`listFriendsForList`, `listFriends`). Without that the owner would be offered to share a list with someone who already has it. Showing a list still reports nothing back, and neither does a friend taking it off their page. A request shows the sender's name and the list it was sent from to that list's owner. A declined request is indistinguishable from a waiting one for its sender. Something sent to a friend (wishes, or a list to manage together) shows that friend what a share link would: the sender's name and the titles. The sender learns of a yes to wishes shared together or to a list (copies tell nobody), and never of a closed notice: an invitation to a list that was closed keeps reading as "invited" to its sender for as long as one that still waits would.

An address a list had before it got a new link no longer opens the list. `oldLinkView` answers it three ways:

- An owner of the list is told the new address.
- Someone logged in who has a purchase on a wish of that list gets those wishes only, each with their own purchase alone: no other buyers, no notes, no other wishes, and not the new address. They can lower or withdraw it there. Giving more, writing a note and putting the wish on a list of their own answer "not found".
- Everyone else gets "not found", like an address that never existed.

Who owns the list is all that decides an owner's answer, and a visitor's is always "not found", so both are the same whatever buyers did.

The page shows whatever the API returned, so the HTML that Nuxt renders on the server can't contain more than the person may see.

A chat app that fetches a link, to show it with the message it was sent in, isn't logged in: it is a visitor. From a list's page it reads the list's name, the owners' names and how many wishes are on it. No wish is named there, because the preview stays in the chat after the list changes or gets a new link. The links that need a login (a Secret Santa group, wishes or a list someone shares, a friend link) send it to the login page, which says what kind of link it is. That is read from the address alone (`sharedLinkKind` in `shared/utils/shared-link.ts`), with nothing looked up, so it names nobody and is the same for a link that doesn't exist. robots.txt (`robotsTxt` in `shared/utils/seo.ts`) lets those apps fetch any page, and search engines only the pages about the site itself (see Search engines in [how it works](how-it-works.md)).

A list has a feed for a feed reader, at the list's address with `/feed.xml` behind it (`server/domain/list-feed.ts`). Unlike the preview it names every wish: its title, description, price, links, picture and group, and when it came onto the list. That is what a visitor sees on the page, and the feed is the visitor's for everyone: a login cookie that comes along is not read, so an owner's reader and a buyer's get the same bytes. `list-feed.ts` reads the list, its groups and its wishes and never purchases or notes (a test reads its source for that), and nothing in the feed moves when someone gives something, its dates included. Fetching the feed is not opening the list: it is not remembered among the lists someone opened. A deleted list and an address from before a new link have no feed. A reader keeps what it fetched, so a wish taken off the list stays in whoever's reader had it, and a reader that runs as a service fetches the secret address from its own servers. The privacy page says both.

Every request about a wish goes through a list link: the URL names the list's token, and the wish must be on that list now (`wishOnList` in `server/domain/placement.ts`). A wish's number alone gives no access. Lowering or withdrawing a purchase and writing a note also work on a wish that left the list; buying more there answers `wish_removed`. A few requests name no list. Deleting your own note and dismissing your own notice go by a random id, and only their owner gets anything but "not found". A share link goes by its own token.

An owner checks off what they got, which is refused only above the number they asked for and reads nothing about buyers but what the next section says. An owner can't be a buyer of their own wish: `setPurchase` answers `forbidden` before it looks at what anyone else ticked. The owner's row never says how many are left, and its count and its + stop only at the number asked for.

Rules that keep an owner from finding out by a detour:

- Taking a wish off your list ("Delete" in the list's edit mode or in the wish's own card, or deleting its group with its wishes) always answers 204, whatever buyers did. A wish no list shows any more is marked deleted. Buyers who bought it still see it for thirty days, marked as taken off; after that the daily purge erases its row, its image and what was ticked and written on it (`server/domain/purge.ts`).
- Lowering an amount below what is bought is always accepted. Buyers then see that none are left.
- Deleting a list takes every wish off it the same way. After that its owners and logged-out visitors get "not found", whatever was bought; buyers still see what they bought on it, for thirty days, and then the purge erases the list. A list with more than one owner can't be deleted, whatever is on it.
- Linking, copying, unlinking, undo, share links and leaving a list never read purchases or notes, so they answer the same whatever was bought. An already bought wish can be linked or copied like any other.
- Notices are about who owns what: a wish linked or unlinked, wishes made joint through a link, a new co-owner. Buying, ticking and writing notes never make one for anyone else. Whoever ticked a wish is told when it is removed (`gone-wishes.ts`): only they are, the owner who removes it isn't told that anyone was, and it names nobody who did it. It links to the list only while the list is on their page and still shows them the wish. A message to the owners does, without a name (see Writing to the owners below). Neither does a copy, by button or by link: it changes nothing for the owners of the original.
- Buying and writing notes never change a wish's `updatedAt` or its place in the list.
- A list's groups come from its owners alone: their names, their order, which wish is in which and whether a group opens folded. `server/domain/sections.ts` reads neither purchases nor notes, and every viewer gets the same groups, whatever buyers did. The server sends every group, an empty one too, and the page leaves out the heading of a group that shows a visitor no wish.
- An owner of a wish or of the list gets a fixed 403 when they try to write a note on it, also on a wish they took off. Deleting a note that isn't yours answers "not found", the same as a note that doesn't exist.
- Pages and API answers are sent with `Cache-Control: private, no-store`. Logging in and out reloads the page.
- Note ids are random, so a gap in a sequence can't hint at notes written elsewhere.

The home page shows someone what they give, per person it is for (`listGivenTo` in `server/domain/purchases.ts`). It holds what the lists on their page would show them of their own, and nothing else:

- The purchases table is read for that person's own rows only, so what anyone else ticked can't change it, and an owner's home page says nothing about what was bought for them. A wish they own themselves is left out.
- A row links to a list that shows the wish, and only to one the person opened or that a friend shows them. A wish that no such list shows is left out, also when a list they never had the link of shows it. So what is on a list they took off their page is gone from the overview until they open that list again, and so is what is on a list that got a new link.
- A wish that left its list stays in the overview, marked "Taken off the list", for as long as it stays on the list's page for its buyer, and goes at the same moment.
- The mark that something is bought (`purchases.in_hand`) is the buyer's own note. `setInHand` writes their own row and leaves `updated_at` alone, and `deliverGifts` sets it once the day to give has passed. `listGivenTo`, the copy of someone's own data, and `setPurchase` for the buyer's own row are the only code that read it, and no list selects it. So neither an owner nor another buyer learns whether something is bought yet.
- What someone writes down themselves, for what is on no list (`own_gifts`), is read and written for that person alone (`server/domain/own-gifts.ts`, which never reads purchases or notes). The name a gift is for is words. The server never matches it to an account: the page puts the gift under a name the person already sees there, and someone with that name gets nothing from it, on their home page, their lists or in a notice.
- The ideas they ticked on other people's lists (see Ideas below) come beside those wishes (`withIdeas` in `server/domain/ideas.ts`), under the same condition: the list is on their page.
- Who someone still looks for a present for (`server/domain/to-find.ts`) is worked out for that person alone, from the lists on their own page, whom they drew themselves, and their own ticks and gifts, which the route hands in: the file reads no purchases or notes. The names they add (`to_find_names`) are words, never matched to an account. Taking someone off (`to_find_skips`) is kept for the one who did it and read for nobody else, so the person taken off never learns it. Only someone who is on that person's page, or whom they drew, can be taken off; any other id is "not found", whether the account exists or not. Whom they drew is on it like anyone else, with nothing that says so (`listDrawn`, which reads the viewer's own row of the draw). The page's answer names whom they took off, to that person alone, so they can be put back by name; the field that does it looks through those names and no other account. The answer doesn't say in which group someone was drawn.

Only `purchases.ts`, `notes.ts`, `list-view.ts` and `gone-wishes.ts` in `server/domain/` read purchases or notes. Tests read the sources of the files behind wishes, lists, placements, sharing, undo, links and notices to keep it that way.

`test/visibility.test.ts` builds two databases that differ only in what buyers did. It checks that each owner and a visitor get identical results from both. What an owner checked off is the same in both: every owner of the wish sees the check, and others see that much less of the wish. The same file checks a tick with a day on it: nothing changes up to and on that day, and one gift after it.

One limit: an owner can register a second account and open their own list as a buyer. Nothing in the code can stop that.

## Following a list

Someone who opened another person's list can get a notice when wishes come onto it (`server/domain/follows.ts`). It is made and shown from the list's feed, so it holds what a visitor sees and nothing buyers did.

- Only the follower learns that they follow. No owner is told, not in a notice and not as a number.
- Following is no key. A notice shows and links only while the list is on the follower's page. A new link, taking the list off the page, and an owner who stops showing it to a friend each end the following and delete its notices, so neither the bell nor a mail hands out an address someone wasn't given.
- Wishes the follower shares are left out.

The evening mail (`notice-mail.ts`) holds the unread notices as the bell shows them, so a message to the owners names nobody there either. It only goes to a confirmed address, because it names other people. An unsubscribe link says which kind of mail it stops and nothing else. Whoever has a forwarded mail can use it, and can open the lists in it.

## What an owner got

There are two ways in which an owner learns who gave something. Both are in `server/domain/purchases.ts`; `server/domain/received.ts` keeps the result (the table `received`) and never reads purchases or notes.

**The day.** A buyer can say when they give a wish (`purchases.give_on`). From the day after, by the calendar in Brussels, `deliverGifts` writes down for every owner of the wish that they got it, on that day and from that person. It runs when a list, the home page, "Gekregen" or a copy of someone's data is asked for, and in the daily cleanup before the purge. It reads only ticks with a day that has passed, so up to and on the day itself, and for a tick without a day, the owner's page is the same as one where nobody ticked anything. `given_quantity` remembers what was shown, so a gift the owner takes off again doesn't come back. If the owner had checked the wish off already, that row is filled in and none is added.

**Their own check.** `markReceived` saves today's date. Of a wish asked for once it fills in who had ticked it. Of a wish asked for more than once or without a limit it doesn't read the ticks at all: a name on the first one would tell what is still to come. There the owner says who gave how many (`setQuantity` in `received.ts`, which knows only what they got and what they asked for).

- A buyer who gives without their name is named in both cases. Giving that way hides the name from the other buyers for good, and from the owners until they got the gift. That includes whoever drew an owner in a Secret Santa: the person who was drawn reads who gave it, the other members don't.
- A buyer whose day is still to come isn't named by a check either.
- Someone who owns the wish could check it off without having it, to see who gives it. That comes with filling in the name; only a day still to come limits it. So nobody does it by accident, the page warns before the first such check in a tab. The warning is the same whether or not anyone ticked the wish.

What someone got is read and changed by that person alone, or by the owners of the wish together when it is a joint one: they see who gave it, when, the last day to use it and the note written with it. The giver is kept as an account (`from_user_id`), so their name goes when the account goes, or as a name the owner typed, which is never matched to an account. What an owner got leaves the list for other people, so nobody buys it again. Of a joint wish the highest number among the owners counts (`receivedCounts`). A wish that is all there is left out for visitors, in the feed and in the notices about new wishes, and for everyone who is logged in, whoever ticked it included (`allReceived`): what someone got is theirs alone. An owner of a joint wish sees it as got on a list of their own and on the page “Gekregen”, never on the other owner's list. Of a wish that is there in part they see how many are still wanted. Another buyer doesn't see the day someone chose. A visitor sees none of it. The ids are random, like those of notes.

## Ideas

Someone who is logged in can put ideas of their own on someone else's list. An idea has the fields of a wish and is seen by the person who wrote it, and nobody else.

- An idea is a row in `ideas`, not a wish. `getListView`, the feed and the preview read wishes, so none of them can come across one, and an idea doesn't count toward the wishes a list can hold.
- `server/domain/ideas.ts` reads and writes the rows of the person asking. Someone else's idea answers "not found", like one that doesn't exist. It reads neither purchases nor notes, and a test reads its source to keep it that way.
- `GET /api/lists/<token>` adds the viewer's own ideas beside the view. The answer to an owner has no such field and an owner can't add one, so nothing tells an owner whether others have ideas. Someone who becomes an owner of the list no longer sees the ideas they had on it.
- A picture under `/uploads` opens for whoever has its address. The picture of an idea has another: `/api/lists/<token>/ideas/<id>/image`, which answers its writer alone and is sent with `no-store`. The name of its file is never sent, and `/uploads` answers "not found" for it.
- Ticking an idea is a mark on the idea itself. It makes no purchase, so the other buyers don't learn of it either.
- The ideas on a deleted list are gone from the list's page at once and are erased with the list after thirty days. A ticked one stays on its writer's home page until then.

The limit: ideas are in the database, where whoever runs the server can read them.

## Writing to the owners

Someone who opened a list can write to its owners, to ask or tell them something, and the owners read it without a name. This is the one thing a buyer does that an owner is shown, and only because the buyer chose to write.

- `server/domain/messages.ts` keeps one conversation per person and list (`list_threads`, with its messages in `list_messages`). `threadsFor` builds what one viewer reads: an owner of the list gets every conversation, each as a random id and its messages; anyone else gets their own. A message says whether an owner wrote it and, only then, that owner's name. The account a conversation is with is read to find the person's own conversation and to tell them of an answer, and is in no answer to anyone.
- An owner answers in a conversation, with their name. On a joint list every owner reads every conversation and any of them can answer.
- The owners get a notice that someone wrote. It names nobody: its row has the owner themselves as its actor, and `listNotices` sends it without a name, an id or a picture. Whoever wrote gets a notice with the name of the owner who answered. A person has one notice per list for each of the two; a newer message replaces it.
- The notice about an answer leads to the list only while the person still has it: a friend shows it to them, or it is among the lists they opened. After a new link it is neither, so the notice never hands out an address they weren't given.
- Everyone can change the words of a message they wrote; someone else's answers "not found". Every reader then sees that it was edited, not when and not what it said before, and nobody gets a notice. The same goes for a note between buyers (`editNote` in `server/domain/notes.ts`), which changes nothing about its wish.
- Everyone can delete a message they wrote; deleting someone else's answers "not found", like a message that doesn't exist. An owner can delete a whole conversation on their list. A conversation whose last message is deleted is gone, and what its writer sends next starts a new one with a new id, which the owners can't tell from a first message by someone else.
- When the person who wrote deletes their account, the conversation stays as it was (`list_threads.user_id` becomes null), so an owner can't match a conversation that went to an account that went. An answer in it then reaches nobody. An owner's answer stays too when that owner's account goes, without a name. Both go when the list itself is erased.
- Writing is for someone logged in, on a list that isn't deleted and has an owner to read it. An owner can't start a conversation: they have nobody to write to but someone who wrote first.
- `server/domain/messages.ts` reads neither purchases nor notes, and a test reads its source to keep it that way. A test checks that a message leaves an owner's view of their wishes as it was.

The limits. The site doesn't say who wrote, but the words can: a message that mentions something only one person knows names that person. An owner who gave the link to one person knows who has it. And who wrote is in the database, where whoever runs the server can read it.

## Secret Santa

A Secret Santa group has one secret of its own: who drew whom. It is kept the way a wish's buyers are kept from its owners, by never sending it.

- `getGroup` in `server/domain/santa.ts` builds a group for one viewer. A member gets the members (name, whether they put a list in, who runs the group) and, of the draw, the one name they drew themselves, with the list that person put in. The name in `gives_to` is read from the viewer's own row and from no other, so the answer is the same whatever the others drew. Of the other rows only whether there is a name: every member sees who has none yet, because they joined after the draw or the person they drew is gone. The person who runs the group gets exactly what any member gets.
- Someone who isn't in the group gets its name, who runs it, how many are in, and whether it can still be joined. No member is named to them but the one who runs it.
- The rows on the home page and the Secret Santa page say how many are in a group and whether the names are drawn. The notices say that someone joined, that someone was taken out, and that the names were drawn or drawn again, never what came out.
- A test builds two databases that differ only in what the other members drew and checks that a member, the organiser and an outsider each get the same answer from both.
- Someone with a name who leaves, or is taken out, takes the whole draw along: every member's name is wiped, and the page reads the same for all who stay. Wiping only the name of whoever had drawn them would show the others who that was. Everyone who stays is told who went.
- Drawing again, for someone who joined later or after someone went, is a new draw of everyone. Fitting the newcomer into the old draw would change one member's name, and that member would know the newcomer now has the name they had. Every other member is told that the names were drawn again.
- A list that a member puts in is handed to every other member as its link: on the group's page beside the member's name, and among their lists "Van anderen" (`listGroupLists`), for as long as both are in the group and the list stays in. It opens for them as it does for anyone who has the link: they are buyers there. Someone who only has the group's link, and isn't in it, gets none of the lists.
- What a member ticks on a list of the person they drew is given without their name unless they say otherwise on the wish (`drewAnOwnerOf`, read by `setPurchase`). Without that, another member who opens the same list would read the draw from who ticked what. The list's page tells them before they tick (`drewOwners`, added by the list's route for the viewer alone).
- `server/domain/santa.ts` reads neither purchases nor notes, and a test reads its source to keep it that way.

Three limits. With three members there are only two possible draws, so each member can work out who drew them; the question before the draw says so, and from four on it can't be done. The draw is in the database, where whoever runs the server can read it. And when an account is deleted after the draw, whoever drew that person is given the name that person had drawn, and so learns that one pair. A deleted account can't be named in a notice, so the draw is mended that way instead of ended, as it is when someone leaves.
