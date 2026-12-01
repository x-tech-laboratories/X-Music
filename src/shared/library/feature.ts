// The library as X-App's base app keeps it: its tables, the steps that lay them out, which of them sync, the track
// history, and the calls every host answers on the database, the same on the desktop's daemon and on the server. What
// needs a computer's own files or programs, such as scanning or playing, is the host tables' (src/shared/host.ts).

// ── Imports ──────────────────────────────────────────────────────────────────

import { define_feature } from '@x-tech-laboratories/x-app/app/define'
import { drizzle_of, eq, synced_tables } from '@x-tech-laboratories/x-app/drizzle'
import { history_methods } from '@x-tech-laboratories/x-app/history'
import type { FilterNode, SortKey } from '@x-tech-laboratories/x-app/filter'
import { in_transaction, type SqlDatabase } from '@x-tech-laboratories/x-app/sql'

import { library_api } from '../api.ts'
import type { PlaylistRow } from '../types.ts'
import { first_row } from './database.ts'
import { track_details } from './details.ts'
import { find_duplicates, type DuplicateReason } from './duplicates.ts'
import { track_history } from './history.ts'
import { describe_upgrade, is_legacy, upgrade_legacy, type UpgradeReport } from './legacy.ts'
import { list_recent_merges, merge_preview, merge_tracks, unmerge, type Resolution } from './merge.ts'
import { migrations } from './migrations/index.ts'
import { default_picard_settings } from './picard.ts'
import { count_play, count_skip, get_player_track, playable_media } from './plays.ts'
import {
  add_to_playlist, create_playlist, delete_playlist, list_playlists, move_in_playlist, playlist_track_ids, remove_from_playlist, rename_playlist
} from './playlists.ts'
import { set_rating } from './ratings.ts'
import {
  albums, artwork, media, media_tags, merge_journal, play_history, playlist_tracks, playlists, settings, tag_writes, track_extras, track_values, tracks,
  values_
} from './schema.ts'
import { group_tracks, library_stats, query_tracks, upgrade_playlist_definitions } from './store.ts'

// ── Tables ───────────────────────────────────────────────────────────────────

// Every table of the library but the music folders, which are each computer's own, syncs, parents first. Whether a
// file is there is each computer's own too, since one may have a drive unplugged that another has.
export const library_tables = synced_tables(
  [values_, albums, tracks, media, media_tags, track_values, track_extras, play_history, tag_writes, playlists, playlist_tracks, merge_journal, artwork],
  { local_columns: { media: ['present', 'last_seen'] } }
)

// The steps drizzle-kit wrote, the first leaving the settings table to the base, which makes it first.
export const library_migrations: string[][] = migrations.map((migration, index) =>
  index === 0 ? migration.statements.filter((statement) => !statement.startsWith('CREATE TABLE `settings`')) : migration.statements
)

// ── Older layouts ────────────────────────────────────────────────────────────

const has_table = (database: SqlDatabase, name: string): boolean =>
  first_row(database, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", name) !== undefined

// A library from before the base app keeps its settings table under its own steps, so the base must not make it again.
function settings_unowned(database: SqlDatabase): boolean {
  if (!has_table(database, 'settings')) return false
  if (!has_table(database, 'schema_versions')) return true
  return first_row(database, "SELECT 1 FROM schema_versions WHERE owner = 'settings'") === undefined
}

// Whether the library was laid out by an older X-Music: numbered rows from before ids every device can make, or a
// settings table the base does not know it has.
export function needs_layout_upgrade(database: SqlDatabase): boolean {
  return is_legacy(database) || settings_unowned(database)
}

// What converting each library from before ids every device can make did, such as references it emptied, for the log
// and for a dry run to report.
const upgrade_reports = new WeakMap<SqlDatabase, UpgradeReport>()

export const upgrade_report_of = (database: SqlDatabase): UpgradeReport | null => upgrade_reports.get(database) ?? null

// Brings such a library in line before any step runs; the base backs it up first. Foreign keys are off while it
// reshapes tables, as SQLite asks, and every reference is checked once they are back on.
export function upgrade_layout(database: SqlDatabase): void {
  database.exec('PRAGMA foreign_keys = OFF')
  try {
    if (is_legacy(database)) {
      const report = upgrade_legacy(database)
      upgrade_reports.set(database, report)
      for (const line of describe_upgrade(report)) console.warn(`converting the library: ${line}`)
    }
    if (settings_unowned(database)) {
      database.exec('CREATE TABLE IF NOT EXISTS schema_versions (owner TEXT PRIMARY KEY, version INTEGER NOT NULL)')
      database.prepare("INSERT INTO schema_versions (owner, version) VALUES ('settings', 1)").run()
    }
  } finally {
    database.exec('PRAGMA foreign_keys = ON')
  }
}

// The days of history an older X-Music kept under its own key move to the base's setting, once.
const old_keep_days_key = 'history.keep_days'

function adopt_keep_days(database: SqlDatabase): void {
  const db = drizzle_of(database)
  const old = db.select({ value: settings.value }).from(settings).where(eq(settings.key, old_keep_days_key)).get()
  if (!old) return
  in_transaction(database, () => {
    db.insert(settings).values({ key: 'history_days', value: old.value }).onConflictDoUpdate({ target: settings.key, set: { value: old.value } }).run()
    db.delete(settings).where(eq(settings.key, old_keep_days_key)).run()
  })
}

// ── Settings ─────────────────────────────────────────────────────────────────

export const library_settings = {
  // Where Picard is on this computer, and whether its files are read again once it closes.
  picard: { default: default_picard_settings, local: true }
}

// ── Calls ────────────────────────────────────────────────────────────────────

// The track history's calls on the database given.
const history_on = (database: SqlDatabase) => history_methods(track_history, () => database)

export const library_feature = define_feature({
  id: 'library',
  migrations: library_migrations,
  tables: library_tables,
  histories: [track_history],
  settings: library_settings,
  on_open: (database) => {
    upgrade_playlist_definitions(database)
    adopt_keep_days(database)
  },
  methods: {
    get_library_stats: (database: SqlDatabase) => library_stats(database),
    list_tracks: (database: SqlDatabase, filter: FilterNode, sort?: readonly SortKey[], limit?: number, offset?: number) =>
      query_tracks(database, { filter, ...(sort ? { sort } : {}), ...(limit === undefined ? {} : { limit }), ...(offset === undefined ? {} : { offset }) }),
    list_track_groups: (database: SqlDatabase, filter: FilterNode, field: string) => group_tracks(database, { filter, field }),
    get_track: (database: SqlDatabase, track_id: string) => track_details(database, track_id),
    set_rating: (database: SqlDatabase, track_ids: string[], rating: number | null) => set_rating(database, track_ids, rating),

    list_playlists: (database: SqlDatabase) => list_playlists(database),
    create_playlist: (database: SqlDatabase, name: string, track_ids?: string[], filter?: FilterNode): PlaylistRow =>
      create_playlist(database, name, { ...(track_ids ? { track_ids } : {}), ...(filter ? { filter } : {}) }),
    rename_playlist: (database: SqlDatabase, playlist_id: string, name: string) => {
      rename_playlist(database, playlist_id, name)
      return list_playlists(database)
    },
    delete_playlist: (database: SqlDatabase, playlist_id: string) => {
      delete_playlist(database, playlist_id)
      return list_playlists(database)
    },
    add_to_playlist: (database: SqlDatabase, playlist_id: string, track_ids: string[]) => add_to_playlist(database, playlist_id, track_ids),
    remove_from_playlist: (database: SqlDatabase, playlist_id: string, track_ids: string[]) => remove_from_playlist(database, playlist_id, track_ids),
    get_playlist_order: (database: SqlDatabase, playlist_id: string) => playlist_track_ids(database, playlist_id),
    move_in_playlist: (database: SqlDatabase, playlist_id: string, track_ids: string[], before_track_id: string | null) =>
      move_in_playlist(database, playlist_id, track_ids, before_track_id),

    list_duplicates: (database: SqlDatabase, reasons?: DuplicateReason[], length_tolerance_ms?: number, limit?: number) =>
      find_duplicates(database, { ...(reasons ? { reasons } : {}), ...(length_tolerance_ms === undefined ? {} : { length_tolerance_ms }), ...(limit === undefined ? {} : { limit }) }),
    get_merge_preview: (database: SqlDatabase, track_ids: string[]) => merge_preview(database, track_ids),
    merge_tracks: (database: SqlDatabase, track_ids: string[], survivor_id: string, resolutions?: Record<string, Resolution>) =>
      merge_tracks(database, { ids: track_ids, survivor: survivor_id, ...(resolutions ? { resolutions } : {}) }),
    undo_merge: (database: SqlDatabase, batch_id: string) => unmerge(database, batch_id),
    list_recent_merges: (database: SqlDatabase, limit: number) => list_recent_merges(database, limit),

    list_versions: (database: SqlDatabase, item_id: string) => history_on(database).list_versions(item_id),
    list_recent_versions: (database: SqlDatabase, limit: number) => history_on(database).list_recent_versions(limit),
    restore_version: (database: SqlDatabase, version_id: string) => in_transaction(database, () => history_on(database).restore_version(version_id)),

    // What a page playing on its own needs: the track as the player shows it, the file it streams, and each listen kept.
    get_player_track: (database: SqlDatabase, track_id: string) => get_player_track(database, track_id),
    get_playable_media: (database: SqlDatabase, track_id: string) => playable_media(database, track_id),
    record_play: (database: SqlDatabase, track_id: string, at: number) => count_play(database, track_id, at),
    record_skip: (database: SqlDatabase, track_id: string, at: number) => count_skip(database, track_id, at)
  },
  api: library_api
})
