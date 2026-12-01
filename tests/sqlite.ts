// Tests reach SQLite through node:sqlite, as the app does, and open the library as every host does, through X-App's
// open_store: the base's settings, sync and history, and X-Music's own steps.

import { DatabaseSync } from 'node:sqlite'

import { app } from '../src/app.ts'
import { field } from '../src/shared/fields.ts'
import { upgrade_report_of } from '../src/shared/library/feature.ts'
import type { UpgradeReport } from '../src/shared/library/legacy.ts'
import { new_id } from '../src/shared/library/database.ts'
import { regexp_matches } from '@x-tech-laboratories/x-app/filter_sql'
import type { SqlValue } from '@x-tech-laboratories/x-app/sql'
import type { Corpus } from './corpus.ts'

export type TestDb = InstanceType<typeof DatabaseSync>

// A connection as a host makes one, without opening the library.
export function bare_db(path = ':memory:'): TestDb {
  const db = new DatabaseSync(path)
  db.function('REGEXP', { deterministic: true }, regexp_matches)
  return db
}

// Opens a library as every host does, and gives back what converting an older one did, if it was one.
export function open_library(db: TestDb): UpgradeReport | null {
  app.open_store(db)
  return upgrade_report_of(db)
}

// Whether opening would back the library up first, as the hosts ask.
export const needs_upgrade = (db: TestDb): boolean => app.needs_upgrade(db)

// An empty library at the current schema, with its history installed.
export function fresh_db(): TestDb {
  const db = bare_db()
  app.open_store(db)
  return db
}

// Loads a corpus into a real database so the SQL path can be compared to the native path.
export function load_corpus(db: TestDb, corpus: Corpus): void {
  const insert_track = db.prepare(`
    INSERT INTO tracks (id, title, album_id, year, track_number, disc_number, length_ms,
                        rating, play_count, skip_count, last_played, added, bpm,
                        compilation, modified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  const insert_album = db.prepare('INSERT OR IGNORE INTO albums (id, match_key, name, added) VALUES (?, ?, ?, 0)')
  const album_id = db.prepare('SELECT id FROM albums WHERE match_key = ?')
  const insert_media = db.prepare(`
    INSERT INTO media (id, track_id, kind, uri, codec, bitrate, samplerate, channels,
                       filesize, mtime, quality_rank, added)
    VALUES (?, ?, 'file', ?, ?, ?, ?, ?, ?, ?, ?, 0)`)
  const insert_value = db.prepare('INSERT OR IGNORE INTO values_ (id, field_id, value) VALUES (?, ?, ?)')
  const value_id = db.prepare('SELECT id FROM values_ WHERE field_id = ? AND value = ?')
  const insert_tv = db.prepare(
    'INSERT INTO track_values (track_id, field_id, value_id, ordinal) VALUES (?, ?, ?, ?)')
  const insert_extra = db.prepare(
    'INSERT INTO track_extras (track_id, field_id, value) VALUES (?, ?, ?)')

  db.exec('BEGIN')
  for (const t of corpus.tracks) {
    const s = t.scalars

    let album: string | null = null
    if (t.album_name !== null) {
      insert_album.run(new_id(), t.album_name, t.album_name)
      album = (album_id.get(t.album_name) as { id: string }).id
    }

    insert_track.run(
      t.id, s.title ?? null, album, s.year ?? null, s.track_number ?? null, s.disc_number ?? null, s.length ?? null,
      s.rating ?? null, s.play_count ?? 0, s.skip_count ?? 0, s.last_played ?? null, s.added ?? 0, s.bpm ?? null,
      s.compilation ?? 0, corpus.now
    )

    for (const m of t.media) {
      insert_media.run(new_id(), t.id, m.uri ?? '', m.codec ?? null, m.bitrate ?? null, m.samplerate ?? null, m.channels ?? null,
                      m.filesize ?? null, m.mtime ?? null, m.quality_rank ?? 0)
    }

    for (const [fid, values] of Object.entries(t.sets)) {
      values.forEach((v, ordinal) => {
        insert_value.run(new_id(), Number(fid), v)
        const row = value_id.get(Number(fid), v) as { id: string }
        insert_tv.run(t.id, Number(fid), row.id, ordinal)
      })
    }

    for (const [fid, v] of Object.entries(t.extras)) {
      if (v !== null) insert_extra.run(t.id, Number(fid), v)
    }
  }
  db.exec('COMMIT')
}

export function run_query(db: TestDb, sql: string, params: readonly SqlValue[]): string[] {
  const rows = db.prepare(sql).all(...params) as { id: string }[]
  return rows.map((r) => r.id)
}

// Inserts a track with only the columns a test cares about, and gives back its new id.
export function add_track(db: TestDb, columns: Record<string, string | number | null> = {}): string {
  const id = new_id()
  const all = { added: 0, modified: 0, ...columns }
  const names = Object.keys(all)
  db.prepare(`INSERT INTO tracks (id, ${names.join(', ')}) VALUES (?, ${names.map(() => '?').join(', ')})`)
    .run(id, ...Object.values(all))
  return id
}

// Column widths and field ids must stay stable; a reused field id silently corrupts a library.
export const set_field_id = (id: string): number => field(id).field_id!
