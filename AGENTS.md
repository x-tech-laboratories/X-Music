# Instructions for AI agents

X-Music is a music player in TypeScript on X-App's base app: a desktop app playing through mpv, and a server that
syncs the library and streams it to a browser or the Android app. Read `README.md` first, then
`docs/architecture.md` for how it fits together; the full design is in `docs/DESIGN-SPEC.md`, and every feature
should match it. Where the design spec disagrees with the
Application Standard or the Design Guidelines (below), the standards win; fix the spec to match.

## Setup and checks

- `nix-shell nix/shell.nix` (or `nix develop ./nix`) gives the pinned toolchain; then `npm install`.
- `npm run typecheck` and `npm test` must pass before you propose a change.
- Run only the tests for what you changed while working (`npx vitest run tests/<file>`); CI runs the full suite.
- To run or screenshot the real app, use the `run-x-music` skill in `.claude/skills/`.
- Known bugs and unfinished work are GitHub issues; `docs/roadmap.md` keeps only long-term themes. Release notes come from the Conventional Commit titles, so there is no changelog.

## Rules

- Code in `src/shared/` stays framework-free and DOM-free; the server, the daemon and the page all import it. Work
  only a host with the files can do (scanning, covers, mpv, Picard) goes in `src/services/`, reached through a host
  table in `src/app.ts`.
- The app and the tests reach SQLite through Node's own `node:sqlite`; add no native SQLite module.
- The library store lives in `src/shared/library/` and imports nothing from `node:`. A schema change is made in
  `schema.ts` and written with `npm run db:generate`; a released migration is never edited. Rows get ids from
  `new_id()`, never an auto-incrementing number, except rows two hosts scanning the same files may both make
  (values, albums, media, tracks a scan creates, plays, artwork): those get ids derived from what they are, through
  the helpers in `database.ts`, so both hosts make the same row.
- Never open the real library (`~/.config/x-music/library.db` or wherever `X_MUSIC_DB` points) from a test or a
  check; use a scratch database.
- Filters run through X-App `filter` and `filter_sql` over the catalogue in `src/shared/query/catalogue.ts`; keep
  SQL and in-memory results in agreement there, as `tests/filter_compile.test.ts` checks.
- Add a test for every behaviour you change, and a failing test first for every bug fix.
- Prefer settings and extension points over changing behaviour for everyone.
- Commit messages follow Conventional Commits and end with an `Assisted-by:` trailer naming the tool.

## X-Tech standards

- Follow the [Application Standard](https://x-tech-laboratories.github.io/standards/application/) and the
  [Design Guidelines](https://x-tech-laboratories.github.io/standards/design/), whose source is `src/content/docs/standards/`
  in [x-tech-laboratories.github.io](https://github.com/x-tech-laboratories/x-tech-laboratories.github.io). Ask before
  changing either, since a change applies to every X-app.
- **Look in X-App before building anything.** Before adding a feature, widget, helper or style, search X-App for it: the
  module table in its [README](https://github.com/x-tech-laboratories/X-App#readme), its
  [guides](https://github.com/x-tech-laboratories/X-App/tree/main/docs/guides), its source, by what the thing does and
  not only by name, and its open issues. Do the same in [Halon](https://github.com/x-tech-laboratories/Halon) for styling.
  Use what is there; where it falls short, extend it there rather than writing a second one.
- **An app's code is only its own subject.** An app keeps its records, rules and outside services, declared through X-App.
  Anything another app could use, such as saving, syncing, history, forms, lists or a page's layout, goes into X-App, or
  Halon for styling, with tests, a README row and its guide, and the app then uses it. If that is out of reach, open an
  issue for it in X-App and say so.
