# X-Music

[![AI readiness](https://img.shields.io/endpoint?url=https://x-tech-laboratories.github.io/badges/x-tech-laboratories/X-Music.json)](https://x-tech-laboratories.github.io/guidelines/readiness/)

<a href="https://liberapay.com/BeatLink/donate"><img alt="Donate using Liberapay" src="https://liberapay.com/assets/widgets/donate.svg"></a> <a href="https://ko-fi.com/I4V52ANK6N"><img alt="Support me on Ko-fi" src="https://ko-fi.com/img/githubbutton_sm.svg"></a>

[![Latest release](https://img.shields.io/github/v/release/x-tech-laboratories/X-Music?style=for-the-badge&logo=github&label=Release)](https://github.com/x-tech-laboratories/X-Music/releases/latest)
[![Download AppImage](https://img.shields.io/badge/Linux-AppImage-blue?style=for-the-badge&logo=appimage&logoColor=white)](https://github.com/x-tech-laboratories/X-Music/releases/latest/download/x-music-x86_64.AppImage)
[![Download Flatpak](https://img.shields.io/badge/Linux-Flatpak-4A90D9?style=for-the-badge&logo=flatpak&logoColor=white)](https://github.com/x-tech-laboratories/X-Music/releases/latest/download/x-music-x86_64.flatpak)
[![Download Android APK](https://img.shields.io/badge/Android-APK-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/x-tech-laboratories/X-Music/releases/latest/download/x-music.apk)
[![Nix Flake](https://img.shields.io/badge/Nix-Flake-5277C3?style=for-the-badge&logo=nixos&logoColor=white)](nix/flake.nix)

<a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/x-tech-laboratories/X-Music"><img alt="Get it on Obtainium" src="https://x-tech-laboratories.github.io/obtainium.png" height="48"></a>

A music player with gmusicbrowser's data model and power: a real library of tracks, ratings, plays and playlists,
filtered and sorted on any field. It runs on X-App's base app and is styled by Halon. On the desktop it plays through mpv
from its own copy of the library. Your own server keeps a synced copy and streams its music to a browser or the
Android app.

The design is in [DESIGN-SPEC.md](docs/DESIGN-SPEC.md). Where it disagrees with the X-Tech
[Application Standard](https://x-tech-laboratories.github.io/standards/application/) or
[Design Guidelines](https://x-tech-laboratories.github.io/standards/design/), the standards win.

## Platforms

| Platform | How |
|----------|-----|
| Desktop | Electron (Linux AppImage and Flatpak). Its daemon keeps a copy of the library, scans this computer's music folders and plays through mpv |
| Web | The server (`npm start`, or the NixOS module), reached in any browser, which plays the server's music folders |
| Android | Capacitor, a portal onto the server, playing its music folders |

Each push to main is released on GitHub with the APK, the AppImage and the Flatpak.

## The one idea worth knowing

**A track is a piece of music, not a file.** It survives renames, moves, format changes, retagging and having no file
at all. Anything that can play it, such as a local file, a second copy in another format or a CUE range inside a
larger file, is a `media` row hanging off it.

Files are identified by an **audio content hash** taken over the audio stream with the tags left out, so retagging
never changes a file's identity and a moved file is still known. AcoustID answers a different question (*is this the
same recording?*) and is a hint on the track, never a key.

## Your data

The library is kept in `library.db`: in the desktop app's profile folder (`~/.config/x-music` on Linux), and on the
server where its config says. Settings → Sync links devices, and every device keeps a full copy. The covers sync with
it. The music files do not: keep them alike with Syncthing or a shared disk, at the same path on every host. Each
host's music folders, and which files it has, are its own.

The database is backed up once a day, keeping the last 14. Settings → Backups backs up by hand and restores a backup,
backing up the current data first. A backup is also taken before the schema is upgraded and before Clear library
empties it. Only the database is backed up; your music files are never copied or touched.

A library made by an older X-Music is backed up and converted the first time this version opens it, every track,
file, rating, play, playlist and merge kept. The conversion is all or nothing. To try it first, close X-Music and run
`npm run upgrade:dry-run -- ~/.config/x-music/library.db`: it upgrades a copy in a scratch folder and reports the time
taken, the rows in each table before and after, and the integrity checks.

### History

Every change to a track is kept as a version: a scan that retags it, an import, a merge and an undo. Any version can be
restored, and a track a merge took away can be brought back with its files. Plays are counted, not edited, so they make
no version. Versions are kept for a year unless Settings → History says otherwise.

The History page lists the latest track changes and merges, newest first, each saying field by field what it changed.
History on a row, or in a track's properties, opens that track's versions. A merge not yet undone has Undo merge, which
puts every track back exactly, plays and playlist places included.

## Getting your library in

The Folders page adds music folders and scans them. Scanning reads tags only: it never overwrites X-Music's own
ratings or play counts, it recognises moved and renamed files by their audio, and it flags files that have gone rather
than deleting their tracks. On the server, the server's folders are seen once signed in.

The Import page reads a gmusicbrowser `gmbrc`: ratings, play and skip counts, the full play history, genres,
groupings, labels and saved lists. A preview parses the file without writing anything, so you see the counts first.

Both can be run again: running either twice, or both in either order, duplicates nothing.

## Syncing your devices

Every copy of the library is a peer of the others: the server and each desktop app, syncing over
[js-libp2p](https://libp2p.io) through X-App, with no account involved. Link two of them once: press **Link a device**
under **Settings → Sync** on either one, pick the other from the devices found on the network (or type its address),
and check that both show the same code before accepting on both. The two copies merge, the newest change to each value
winning, and the other linked devices are introduced. After that, changes go both ways within seconds, pass on through
any device both reach, and a device that is offline catches up once it is back. **Remove** stops a device syncing.
The Android app keeps no copy: it plays from the server it signs in to.

A computer or server syncs on port **27801**, over TCP and over UDP (WebRTC-Direct), both of which a firewall must
let in; it was 7801 before. `X_MUSIC_PEER_PORT`, the port under **Settings → Sync → Advanced** or the NixOS
option `syncPort` move it. Old and new versions do not sync with each other, so update every device together. Every
call between two devices is sealed with their keys and travels Noise-encrypted.

**Daemon settings**, folded at the end of the desktop app's Settings, choose which daemon the window works on: this
computer's, or another at its https address, signed in once with its owner's password. They also say whether web pages
on other devices may reach this computer's daemon, always over https. None of it changes sync between devices.

## Searching

The search box takes plain words, found in titles, artists, albums, album artists, genres, comments and lyrics, and
conditions on any field. Each is shown as a chip that takes it away again:

```
blue                      words; the last one may be the start of a word
artist:miles  genre:jazz,blues  title:/^So/
artist="miles davis"      exact, whatever its case
rating:>3  rating:>=4.5   stars up to 5, else 0 to 100
year:1965..1970  bpm:120..130  length:>4:00
played:<30d  added:>6m  added:2024-03  added:<2024
-live  -genre:blues       leave out what a term matches
```

## Running the server

On NixOS, the flake's module runs it:

```nix
inputs.x-music.url = "github:x-tech-laboratories/X-Music?dir=nix";
# in a configuration:
imports = [ inputs.x-music.nixosModules.default ];
services.x-music = {
  enable = true;                         # the page on port 7800
  adminsFile = "/etc/x-music/owner";     # the owner's password hash
  openFirewall = true;                   # port 7800, and syncPort (27801) on TCP and UDP
};
```

Elsewhere, `npm start` serves the page and the API on port 7800, and syncs on port 27801 over TCP and UDP. It reads
`X_MUSIC_CONFIG` (see `config.example.json`) and the owner's password hash from the file `X_MUSIC_PASSWORD_HASH_FILE`
names, which `npm run hash-password -- <file>` writes, asking for the password rather than taking it on the command
line. An install has one owner and no other users: sign in with the password alone, and add the server's music folders
under Folders. An older accounts file with several lines signs in with the first.

A reverse proxy in front of it should not buffer `/api/stream/` and should allow long reads, since a song streams for
minutes.

## Other programs

Every call is described once in `src/shared/api.ts` and offered as MCP tools and in an OpenAPI document. The server
offers them at `/api/mcp` to a signed-in token. The desktop app offers them on this computer only, once **Settings →
MCP server** turns that on, at `http://127.0.0.1:3919/mcp`, and shows the command that adds it to Claude Code. Calls
that only read are marked read-only, and calls that delete or overwrite data are marked destructive. Lengths are in
milliseconds, ratings and the volume 0 to 100, dates Unix milliseconds, and ids are opaque strings from the `list_`
and `get_` calls.

## Development

```bash
nix-shell nix/shell.nix   # Node 24 and Electron; mpv comes from PATH
npm install
npm run dev               # the desktop app on dev-data/desktop, reloading as the code changes
npm run dev:server        # the server, and npm run dev:web for the page against it
npm test                  # one pass of the tests
npm run typecheck
npm run lint
```

| Command | Does |
|---|---|
| `npm run build`, `build:desktop`, `build:android` | The server's page, the desktop app, and the APK |
| `npm run dist` | The desktop AppImage and Flatpak |
| `npm run coverage` | The tests with coverage; the floor in `config/vitest.config.ts` only rises |
| `npm run bench` | The performance budget benchmarks, on 50k generated tracks (`X_MUSIC_BENCH_SIZE` for fewer) |
| `npm run db:generate` | A migration for a change to `src/shared/library/schema.ts` |
| `npm run upgrade:dry-run -- <library.db>` | The upgrade of an older library, tried on a copy |
| `scripts/run.sh` | The built desktop app on a scratch profile, or your own with `--real-library` |

The hosts log at the levels `X_MUSIC_LOG` sets: a level (`critical`, `error`, `warn`, `info`, `debug`) or one per
scope, such as `warn,play:debug`. The desktop's daemon writes its log to `daemon.log` in the profile folder, and the
server to its journal. `X_MUSIC_MPV` names the mpv to play with when none is on `PATH`.

See [docs/architecture.md](docs/architecture.md) for how it fits together, [docs/roadmap.md](docs/roadmap.md) and the [issues](https://github.com/x-tech-laboratories/X-Music/issues) for
what is known to be wrong or unfinished, and DESIGN-SPEC §13 for the tests. The load-bearing one is
`tests/filter_compile.test.ts`, which checks the SQL filters against the in-memory ones over a generated library.

## Contributing

X-Music is an [X-Tech Laboratories](https://x-tech-laboratories.github.io) project, and AI-assisted contributions are
welcome. Read [AGENTS.md](AGENTS.md) and the
[AI policy](https://github.com/x-tech-laboratories/.github/blob/main/AI_POLICY.md), and say in your pull request how
AI was involved.

## Licence

X-Music is free software, licensed under the [GNU General Public License](LICENSE), version 3 or (at your option) any
later version.
