// X-Music on X-App's base app: a library from before the base opening as it did, two hosts that scan the same file
// making the same rows, the server streaming only its own music folders, older cached covers moving to the synced
// files, and the page's own player streaming through the server.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { folder_file_store } from '@x-tech-laboratories/x-app/node_file_store'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { app } from '../src/app.ts'
import { adopt_cached_covers } from '../src/daemon/services.ts'
import { streamable_path, stream_prefix } from '../src/server/services.ts'
import { add_root } from '../src/shared/library/store.ts'
import { create_upserter } from '../src/shared/library/identity.ts'
import { library_migrations, library_tables } from '../src/shared/library/feature.ts'
import { add_track, bare_db, fresh_db, type TestDb } from './sqlite.ts'

let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'x-music-base-'))
})

afterEach(() => rmSync(folder, { recursive: true, force: true }))

const one = <Row>(db: TestDb, sql: string, ...params: (string | number)[]): Row => db.prepare(sql).get(...params) as Row

// ── An older library ─────────────────────────────────────────────────────────

describe('a library from before the base app', () => {
  // As X-Music 0.1 left it: its own steps under the owner "library", its own settings table, and its own key for the
  // days of history.
  function older_library(): TestDb {
    const db = bare_db()
    db.exec('CREATE TABLE schema_versions (owner TEXT PRIMARY KEY, version INTEGER NOT NULL)')
    for (const statement of library_migrations.flat()) db.exec(statement)
    db.exec("CREATE TABLE `settings` (`key` text PRIMARY KEY, `value` text NOT NULL, CONSTRAINT \"settings_has_key\" CHECK(\"key\" IS NOT NULL))")
    db.prepare("INSERT INTO schema_versions (owner, version) VALUES ('library', ?)").run(library_migrations.length)
    db.prepare("INSERT INTO settings (key, value) VALUES ('history.keep_days', '90'), ('picard', ?)").run(JSON.stringify({ path: '/opt/picard', rescan: false }))
    add_track(db, { title: 'So What' })
    return db
  }

  it('is backed up first, then opens with its tracks, its settings kept and its days of history under the base key', () => {
    const db = older_library()
    expect(app.needs_upgrade(db)).toBe(true)

    app.open_store(db)

    expect(one(db, 'SELECT COUNT(*) AS n FROM tracks')).toEqual({ n: 1 })
    expect(one(db, "SELECT version FROM schema_versions WHERE owner = 'settings'")).toEqual({ version: 1 })
    expect(one(db, "SELECT value FROM settings WHERE key = 'history_days'")).toEqual({ value: '90' })
    expect(db.prepare("SELECT 1 FROM settings WHERE key = 'history.keep_days'").get()).toBeUndefined()
    expect(JSON.parse(one<{ value: string }>(db, "SELECT value FROM settings WHERE key = 'picard'").value)).toEqual({ path: '/opt/picard', rescan: false })
    expect(app.needs_upgrade(db)).toBe(false)
  })

  it('opens a new library with the base making the settings table', () => {
    const db = fresh_db()
    expect(one(db, "SELECT version FROM schema_versions WHERE owner = 'settings'")).toEqual({ version: 1 })
    expect(one(db, "SELECT version FROM schema_versions WHERE owner = 'library'")).toEqual({ version: library_migrations.length })
  })
})

// ── Two hosts ────────────────────────────────────────────────────────────────

describe('two hosts scanning the same music', () => {
  it('make the same track, file, album and values, so sync merges them into one', () => {
    const scan = (db: TestDb) => create_upserter(db)(
      { title: 'So What', album: 'Kind of Blue', artist: 'Miles Davis', sets: { genre: ['Jazz'] } },
      { uri: '/Storage/Files/Music/Miles Davis/01 So What.flac' },
      { metadata: true }
    )
    const desktop = fresh_db()
    const server = fresh_db()

    const on_desktop = scan(desktop)
    const on_server = scan(server)

    expect(on_server).toEqual(on_desktop)
    const ids = (db: TestDb) => ({
      albums: db.prepare('SELECT id FROM albums ORDER BY id').all(),
      values: db.prepare('SELECT id FROM values_ ORDER BY id').all()
    })
    expect(ids(server)).toEqual(ids(desktop))
  })

  it('keep whether a file is there on each device, and the music folders to each host', () => {
    const media = library_tables.find((table) => table.name === 'media')
    expect(media?.local_columns).toEqual(['present', 'last_seen'])
    expect(library_tables.map((table) => table.name)).not.toContain('roots')
  })
})

// ── Streaming ────────────────────────────────────────────────────────────────

describe('the server\'s stream', () => {
  it('streams a file only from inside one of the server\'s music folders', () => {
    const db = fresh_db()
    const music = join(folder, 'Music')
    mkdirSync(music)
    add_root(db, music)
    const track = add_track(db, { title: 'Inside' })
    const insert = db.prepare("INSERT INTO media (id, track_id, kind, uri, added) VALUES (?, ?, 'file', ?, 0)")
    insert.run('inside', track, join(music, 'a.flac'))
    insert.run('outside', track, join(folder, 'secrets.txt'))
    insert.run('sneaky', track, `${music}/../secrets.txt`)
    insert.run('prefix', track, `${music}-other/b.flac`)

    expect(stream_prefix).toBe('/api/stream/')
    expect(streamable_path(db, 'inside')).toBe(join(music, 'a.flac'))
    for (const id of ['outside', 'sneaky', 'prefix', 'missing']) expect(streamable_path(db, id)).toBeNull()
  })
})

// ── Covers ───────────────────────────────────────────────────────────────────

describe('covers an older X-Music cached', () => {
  it('move into the synced files once, under the sha256 they were kept by', async () => {
    const db = fresh_db()
    const cached = join(folder, 'artwork', 'ab', 'cover.png')
    mkdirSync(join(folder, 'artwork', 'ab'), { recursive: true })
    writeFileSync(cached, 'a picture')
    const { createHash } = await import('node:crypto')
    const hash = createHash('sha256').update('a picture').digest('hex')
    const track = add_track(db, { title: 'Covered' })
    db.prepare("INSERT INTO artwork (id, track_id, source, hash, path, found_at) VALUES ('art', ?, 'folder', ?, ?, 0)").run(track, hash, cached)
    db.prepare("INSERT INTO artwork (id, track_id, source, hash, path, found_at) VALUES ('gone', ?, 'folder', 'f00d', '/no/such/file.png', 0)").run(add_track(db))
    const store = folder_file_store(join(folder, 'covers'))

    expect(await adopt_cached_covers(db, store)).toBe(1)
    expect(await store.has(hash)).toBe(true)
    expect(await adopt_cached_covers(db, store)).toBe(0)
  })
})

// ── Page ─────────────────────────────────────────────────────────────────────

describe('the page\'s content policy', () => {
  it('lets the page load a plugin, whose page side is imported from a data: address', () => {
    const page = readFileSync(new URL('../src/web/index.html', import.meta.url), 'utf8')

    expect(page).toContain("script-src 'self' data:;")
  })
})
