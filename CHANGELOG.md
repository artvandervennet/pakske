# Changelog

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
