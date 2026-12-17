// X-Music as X-App's base app runs it: its name, ports and files, the library every device keeps, and what the
// computer or server holding the music answers itself: its music folders, the desktop's player and Picard.

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_app, type AppMethodsOf } from '@x-tech-laboratories/x-app/app/define'
import type { SqlDatabase } from '@x-tech-laboratories/x-app/sql'

import manifest from '../package.json' with { type: 'json' }
import { files_api, picard_api, player_api } from './shared/api.ts'
import { library_feature, needs_layout_upgrade, upgrade_layout } from './shared/library/feature.ts'
import { artwork } from './shared/library/schema.ts'
import { drizzle_of, isNotNull } from '@x-tech-laboratories/x-app/drizzle'

// ── Covers ───────────────────────────────────────────────────────────────────

// Every cover the library still names, by the sha256 it is kept under, so sync sends those and forgets the rest.
function referenced_covers(database: SqlDatabase): string[] {
  return drizzle_of(database).selectDistinct({ hash: artwork.hash }).from(artwork).where(isNotNull(artwork.hash)).all().map((row) => row.hash!)
}

// ── App ──────────────────────────────────────────────────────────────────────

export const app = define_app({
  id: 'x-music',
  name: 'X-Music',
  env_prefix: 'X_MUSIC',
  version: manifest.version,
  summary: 'Serves X-Music as a web app that streams your music, and syncs its devices.',
  // What an AI client reads first about X-Music, wherever the MCP endpoint runs.
  instructions: [
    'X-Music is a music player holding one person\'s music library: tracks, the files they play from, ratings, plays and playlists.',
    'A track is a piece of music, not a file; its ids, like every id here, are opaque strings from the list_ and get_ calls.',
    'Lengths and positions are in milliseconds, ratings and volume 0 to 100, dates Unix milliseconds.',
    'get_library_stats and list_tracks are the places to start.'
  ].join(' '),
  data_name: 'music library',
  // The file and backup names an older version used, so its library and backups carry on.
  database_file: 'library.db',
  backup_prefix: 'library',
  ports: { server: 7800, peer: 27801 },
  server_example: 'https://music.example.org',
  token_prefix: 'xm',
  synced_theme: true,
  local_mcp: { default_port: 3919 },
  // A browser or a phone plays the server's files in an <audio> element.
  phone: 'portal',
  synced_files: { folder: 'covers', referenced: referenced_covers },
  host_tables: {
    // The music folders and files of the computer or server that has them.
    library_files: { hosts: ['desktop', 'server'], api: files_api },
    // mpv in the desktop's daemon, playing this computer's files.
    player: { hosts: ['desktop'], api: player_api },
    // Picard opens windows on this computer, so only its own window reaches it.
    picard: { hosts: ['desktop'], network: 'none', api: picard_api }
  },
  upgrade_layout: { needed: needs_layout_upgrade, run: upgrade_layout },
  features: [library_feature]
})

// ── Calls ────────────────────────────────────────────────────────────────────

// Every call the page can make on the library, as it makes them, without the database.
export type MusicMethods = AppMethodsOf<typeof app>
