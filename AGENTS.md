# Pakske

Rules for AI coding tools that work in this repository. `CLAUDE.md` takes them from this file.

## No AI watermarks

Nothing in this repository, or in its pull requests and issues, says that an AI tool made it.

- A commit message gets no `Co-Authored-By: Claude …` trailer, and no other line that names an AI tool.
- A pull request description, an issue or a comment gets no "Generated with Claude Code" line, and no other note of that kind.
- Code, comments and docs get no such note either.

Claude Code adds the first two by default: leave them off.

## Conventional commits

Every commit subject and every pull request title starts with `feat: `, `fix: ` or `chore: `, then one sentence in the imperative, with a small first letter and no full stop.

- `feat:` adds something a person using the site can do or see.
- `fix:` repairs something that was wrong for them.
- `chore:` is everything else: docs, CI, tests, dependencies, tidying up.

No other type and no scope: `fix: keep the scroll bar's colours`, not `fix(ui): …` or `refactor: …`. A `feat` or a `fix` comes with a changeset. A pull request is squashed, so its title is the commit that lands on `main`: CI checks the title and the commits.

## Test accounts

An account made to try the site on a local or throwaway copy, by hand or in a browser script, is always the same one:

- Email: `me@vandervennet.art`
- Password: `testtest` (the site asks for at least 8 characters)

When a check needs more people, they get the same password and a name after a plus: `me+lotte@vandervennet.art`, `me+mom@vandervennet.art`. Whoever makes the copy says which accounts are in it.

This is never a password on the live site. `test/api-check.sh` and the unit tests keep their own made-up people at `example.test`: nobody logs in as them.
