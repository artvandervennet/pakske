# Changelog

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
