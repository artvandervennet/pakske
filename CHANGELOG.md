# Changelog

## 1.9.1

### Patch Changes

- 8652fee: The buttons in every question Pakske asks work again. Since 1.9.0 neither "Annuleren" nor the button that says yes did anything, so ticking a wish of your own, deleting a wish or a list, removing a friend and drawing names for Secret Santa got stuck.
- 8652fee: The question before you delete a wish is a few short lines now, and its button says what it does: "Wens verwijderen", or "Van deze lijst halen" when the wish is on another list too. The question before you tick a wish of your own says "Toch aanvinken" instead of "Doorgaan".

## 1.9.0

### Minor Changes

- 0b34473: Pakske's buttons, header menu, password fields and share sheet are now [artui](https://github.com/artvandervennet/artui) components painted by Gesso 2, which no longer has elements of its own. The site looks and works as before; the drips, tape and brushstrokes are new drawings, and the rows of the folded menu are a little taller.
- f8d53cf: Showing whose name you drew in a Secret Santa group first spins the group's names past: the reel gets going, runs down, hesitates on one name, and lands on yours with a splash of paint.

### Patch Changes

- 7b94da4: Use Gesso 2.0.0. What changed: https://github.com/artvandervennet/gesso/blob/v2.0.0/CHANGELOG.md

## 1.8.1

### Patch Changes

- c4bce2d: The home page gives search engines a second name for the site, its address `pakske.vandervennet.art`. Google shows that one when it won't show "Pakske" because another site may already go by it.

## 1.8.0

### Minor Changes

- 6722f54: "Wat je geeft" on the home page is now a list of people, a line each. A line says where you stand with that person: "nog niets", or how many of their gifts you have bought ("1/2"), with a tick when all are. Who has nothing comes first, so the top of the list is who you still have to find something for. Above it a bar shows how much of it is bought, how much is still to buy, and who has nothing yet; it moves with every box you tick. The boxes, the lines and the bar move as the ticks and the wishes on a list do.
  
  Open a line to see that person's gifts and their "Gekocht" boxes, and to write down a gift that is on no list. A person you have nothing for is there once their list is on your page, or when you drew them in a Secret Santa: their line has a button to each of their lists, and a cross to take off someone you are not buying for. "Iemand toevoegen" adds a name yourself, for someone without a list or an account; type the name of someone you took off and they come up to be put back. Only you see any of it.
  
  The three tabs that filtered what you give (Alles, Nog te kopen, Gekocht) are gone, and so is the form that asked "Voor wie?": the order of the list and the count on each line replace the tabs, and a gift is now written down inside the line of the person it is for.

## 1.7.0

### Minor Changes

- f0e4f53: "Wat je geeft" on the home page keeps track of what you still have to buy. Every row has a box, "Gekocht", and three tabs above the rows show everything, what is "Nog te kopen", or what is "Gekocht". Only you see those marks. Giving more of a wish takes its mark off again.
- 4fc0d50: With "Iets noteren dat op geen lijst staat", under "Wat je geeft" on the home page, you write down a gift that is on nobody's list, and who it is for. A name is enough, so it also works for someone without an account, and that person never sees it. It goes under that person's name beside what you ticked for them, with the same "Gekocht" box.

### Patch Changes

- 0f67f91: A wish's name can be selected, to copy it: drag over it in the row, or double-click it in the opened wish. On a phone you hold a finger on it. On a list of your own that still moves the row, and there the opened wish has the name as a field.

## 1.6.0

### Minor Changes

- 6aa4512: Change the words of a note or a message you wrote: a pencil beside it opens it as a field with "Opslaan" and "Annuleren" under it; Ctrl+Enter and leaving the field save too, and Escape cancels. A note or message that was changed says "(bewerkt)" after its time. Nobody gets a notice of an edit, and the old words are not kept.
  
  Deleting a note or a message of your own now asks first. So does taking a list of someone else off your overview, and removing a wish's photo or your profile picture.

## 1.5.2

### Patch Changes

- 7e4457a: Take out sentences that said what a button or a heading already says: the instruction in the edit bar of a list and of the lists page, the hint under "Anoniem geven" on a wish, and a line each on the landing page, the forgot-password page, a friend's link, Secret Santa and Settings. A few others are shorter.

## 1.5.1

### Patch Changes

- b651a3f: Leave "Delen" as it was after its sheet closes on an iPhone: the button no longer comes back filled with the keyboard's outline around it. The same for "Budget instellen" after the budget is taken off. Someone using the keyboard still gets the outline.

## 1.5.0

### Minor Changes

- df8424f: Set a budget on someone else's list and see the wishes that cost no more, with the ones without a price below them, under a rule of their own. Every price now shows in your own currency: euro, or the one you choose under "Munt" in Settings. A price in another currency is converted at the European Central Bank's rate of the day.

### Patch Changes

- 309a849: Use Gesso 1.10.4. What changed: https://github.com/artvandervennet/gesso/blob/v1.10.4/CHANGELOG.md

## 1.4.0

### Minor Changes

- d8abe0d: Give a wish with a link to a bol.com product its name, picture and price, on a site that has the keys of a bol.com partner account (`NUXT_BOL_CLIENT_ID` and `NUXT_BOL_CLIENT_SECRET`).
- 4db2e7d: Choose, when you delete a group, whether its wishes stay on the list or are deleted with it.
- 4db2e7d: Drag a group by its handle in a list's edit mode to move it with its wishes to another place among the groups.
- 4db2e7d: See where a dragged wish or group will land: the others slide out of its way while you drag, and it settles into the gap when you let go.
- d8abe0d: Paste a link where you type a new wish and it becomes the wish's link. A link alone also gets its name from the shop's page, next to the picture and the price.
- d8abe0d: Give a wish a price: the page of its first link fills it in where the shop says what the product costs, and you can correct it, take it off or type one yourself. Everyone who sees the wish sees its price, and a product link you import brings its price along. A link to a product at Amazon gets its picture and its price too. You choose the currency of a price beside its amount.

### Patch Changes

- a63c026: Hand the bol.com keys to the server when the site runs under Docker: `compose.yaml` left them out, so a link to bol.com gave a wish nothing there.
- 4db2e7d: Keep the text of a note or wish the server refuses, also when its card was folded or edit mode had started, and say why a group, a fold or a delete was refused after you pressed “Klaar”.

## 1.3.0

### Minor Changes

- 5885fb9: Add a changelog at `/changelog`, linked from every footer, with what was added and fixed in each release, and an RSS feed of it.
- 65cb286: Show a renamed list or group, a wish's text, links and amount, and a deleted wish, group, co-owner or note the moment you make the change, and put it back with the reason when the server refuses. A wish you tick is marked as yours at once too. The same goes for taking lists off your page or deleting them, answering and withdrawing friend requests, removing a friend, the notices, a Secret Santa group's name, your name and profile picture, deleting messages, and sharing with a friend. A wish, a group, a note or a message you add is there the moment you press, and so are a friend request you send or accept, and a photo you remove. Deleting or leaving a list or a Secret Santa group takes you on at once, and brings it back with the reason if the server refuses.
- 5885fb9: Follow a list in a feed reader: every list has an RSS feed at its link, with the wishes as a visitor sees them, and the share sheet copies its address.
- 65cb286: Show a tick the moment you press it, with its check drawing itself on and a new number rolling into the count, and save it behind that.
- 65cb286: Put the wishes on a list in groups with a name, and fold a group away.

### Patch Changes

- d471afe: Use Gesso 1.10.3. What changed: https://github.com/artvandervennet/gesso/blob/v1.10.3/CHANGELOG.md

## 1.2.1

### Patch Changes

- 33c5b6f: Use Gesso 1.10.2. What changed: https://github.com/artvandervennet/gesso/blob/v1.10.2/CHANGELOG.md

## 1.2.0

### Minor Changes

- a6b8376: Add an accessibility statement at `/accessibility`, linked from every footer. It follows the model statement Belgian public bodies use (Implementing Decision (EU) 2018/1523): Pakske partially meets EN 301 549 (WCAG 2.1 AA), and the statement lists where it falls short (wish photos have no text alternative, and the button to give one more of a wish is named differently from the number it shows), how the site was checked, where to report a problem, and that Unia takes complaints.

## 1.1.0

### Minor Changes

- dc4b988: The home page tells a visitor who isn't logged in what Pakske is: how it works in four steps, what else it does (importing from a shop, lists with more than one owner, friends, Secret Santa), and that it costs nothing. It replaces the empty "no lists yet" band they saw before.

### Patch Changes

- 79d4a57: Let search engines fetch the sitemap. robots.txt closed every address but the indexed pages and their files, and the sitemap was one of the addresses it closed.
- ce43f09: Use Gesso 1.10.1. What changed: https://github.com/artvandervennet/gesso/blob/v1.10.1/CHANGELOG.md

## 1.0.2

### Patch Changes

- 1f4369b: Rebuild the theme with Gesso 1.10.0, which writes the dark scheme with `light-dark()`. Every colour is the same; a browser without `light-dark()` now shows the light scheme. The pages also say in a meta tag that they have both colour schemes, so the canvas, the scrollbars and the form controls are in the visitor's scheme before the stylesheets load.

## 1.0.1 — 2026-11-30

- chore: use Gesso 1.10.0
- Say that the site needs JavaScript when a browser has it off
- Write a changelog with every release

## 1.0.0 — 2026-11-27

The first release.
