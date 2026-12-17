# Architecture

X-Music runs on X-App's base app. `src/app.ts` is its `define_app`: its name, ports and files, the library feature
whose tables every device keeps and syncs, the covers it syncs as files, and the host tables, which are the calls a
computer or server answers for itself because they need its disks or programs: its music folders, the desktop's
player, and Picard.

![X-Music's hosts: the desktop app plays through mpv from its own copy of the library, the home server keeps a synced copy and streams its music folders to a browser and the Android app, and Syncthing keeps the music files alike on both](diagrams/system.png)

The drawing's source is `docs/diagrams/system.drawio`; export it to `system.png` again after changing it.

## Hosts

- **The desktop app** is Electron. Its daemon keeps `library.db`, syncs it, scans the computer's music folders, keeps
  the covers, opens Picard, and plays through mpv. The page reaches the player through the `player` host table and
  hears it through the `player_status` and `player_position` events.
- **The server** (`npm start`, or the NixOS module) keeps a synced copy of the library and scans its own music folders.
  It streams a file at `GET /api/stream/<media id>`, with HTTP ranges, but only a file inside one of its own folders.
- **A browser** signs in to the server and plays in an `<audio>` element. Its sign-in lets the stream through.
- **The Android app** is a portal onto the server. An `<audio>` element sends no bearer token, so the page asks the server
  for a signed link to the one file (`page().media_src`, X-App's `server/media_links`).

Every copy is an X-App sync peer: two copies link once with **Link a device**, both showing the same code, which the
user accepts on both, and then send each other their changes over [js-libp2p](https://libp2p.io), Noise-encrypted.
Each daemon, the server's included, is a libp2p node whose peer ID comes from `sync-peer-key` beside the database;
devices find each other by mDNS. Daemons listen on TCP and UDP (WebRTC-Direct) on the sync port **27801**
(`ports.peer` in `src/app.ts`; X-App keeps every app's from 10000 to 32767), which `X_MUSIC_PEER_PORT`, Settings or the
NixOS module's `syncPort` move. `POST /api/device/get_sync_status` on the daemon's socket lists the node's addresses,
each ending in `/p2p/` and its peer ID. An install has one owner, who signs in with a password alone, from the
`X_MUSIC_PASSWORD_HASH_FILE` file; there are no other users or roles.

Every host shows the same page. Where the host has no `player` table, the page runs its own queue on X-App's
`PlayQueue` and `AudioEngine`, so the queue, repeat, shuffle and play counting behave alike on mpv and in `<audio>`.

## Source layout

```
src/
  app.ts               the define_app every part runs from
  shared/              runs on the server, in the daemon and in the page; no DOM and nothing from node:
    library/           the store as a define_feature: Drizzle schema, migrations, identity, albums, merge,
                       duplicates, history, playlists, and the upgrade of a library from before the base app
    query/             the tracks as an X-App filter catalogue, and the search bar's words
    import/            reading and importing gmusicbrowser's gmbrc
    api.ts             every call described once: the library's, and the host tables' (files, player, Picard)
    fields.ts, format.ts, filter_shapes.ts, viewstate.ts, types.ts
  services/            the hosts' own work, run by the daemon and the server alike: scanning, audio hashes,
                       covers, the player on mpv, Picard and the log
  daemon/              the desktop's daemon on X-App's run_daemon, with its services
  server/              the web server on X-App's run_server, with the stream route
  main/, preload/      the desktop app, one call each to X-App's run_desktop and run_preload
  web/                 the React page on X-App's render_app
    pages.tsx          Library, Folders, Import, Duplicates and History in the sidebar
    views/, widgets/   the pages and X-Music's own widgets: the song list, filter panes, player, properties, merge
    stores/            the library's results, and the player on the daemon's mpv or on the page's own <audio>
    lib/               calls to the data, the host tables and the desktop, and the page's log
config/                the TypeScript, Vite, Electron, Vitest and electron-builder configs, from X-App's presets
nix/                   the flake on X-App's Nix lib
tests/                 one *.test.ts or *.test.tsx per behaviour
bench/                 performance budget benchmarks
```

## Data

A track is a piece of music, not a file. Each file it plays from is a `media` row, identified by an audio content hash
taken over the audio stream alone, so a retag leaves its identity alone and a moved file is still known. The full
model is in [DESIGN-SPEC.md](DESIGN-SPEC.md) §3.

The library's tables are synced through the base, and so are the settings, the history of every track, and the
playlists. Two hosts may scan the same files: Syncthing keeps `/Storage/Files/Music` alike on the desktop and the
server, and both scan it. So the rows a scan makes get ids derived from what they are (X-App's `derived_ids`), not
random ones:

| Rows | Id derived from |
|---|---|
| values (artists, genres, labels…) | the field and the value |
| albums | the album's match key |
| media | the file's URI and subtrack |
| tracks a scan creates | the first file's URI and subtrack |
| plays | the track, the time and the kind |
| artwork | the album or the track |

A file scanned on both hosts therefore makes the same rows, and sync finds nothing to fight over. Whether a file is
there (`media.present`, `media.last_seen`) is each device's own and is not synced, and so are the music folders
(`roots`). A play count is a plain column, so when two devices play the same track while apart, the last write wins
(see [issue #96](https://github.com/x-tech-laboratories/X-Music/issues/96)).

Covers are kept as X-App synced files in a `covers` folder, each named by its sha256, which `artwork.hash` holds. Sync
sends the ones the library still names. Covers cached by an older X-Music are moved in once, when the daemon starts.

X-Music's settings sit in the base's settings table. Picard's program and its rescan switch are this computer's own.
The base's `history_days` sets how long track versions are kept, and an older `history.keep_days` is taken over.

A library from before the base app is backed up and brought into the base's layout before any migration runs
(`upgrade_layout`): its own settings table is converted, with foreign keys off while that runs. Older libraries are
converted step by step (`legacy.ts`) as before. `npm run upgrade:dry-run` tries this on a copy.

## Playback

On the desktop, `src/services/player.ts` runs X-App's `PlayQueue` on its `MpvEngine`. `library_source` is the queue's
source: it picks a track's best file that is present and counts plays and skips in the library. The page drives it
through the `player` table and redraws from its events.

Everywhere else, `src/web/stores/player.ts` runs the same `PlayQueue` on X-App's `AudioEngine`, with a source whose
files come from `get_playable_media` and whose address comes from `page().media_src("/api/stream/<id>")`.

## Packaging

The flake lives in `nix/`, reached as `github:x-tech-laboratories/X-Music?dir=nix`: `packages.default` is the server
and the built page, `packages.desktop` the desktop app with mpv on its path, and `nixosModules.default` the server's
NixOS module (`services.x-music`, port 7800, `syncPort` 27801 from `sync_port` in `nix/app.nix`, both opened by
`openFirewall`), all from X-App's Nix lib. CI runs X-App's actions: build, tests and
lint on every push and pull request. On every push to main it also builds the desktop AppImage and Flatpak and the
Android APK, released as the latest GitHub release.
