// The music folders' host table on a scratch library and folder: folders kept, a scan telling the page how it goes and
// recording its writes, gmusicbrowser's file previewed, playlist files read and written, a cover kept with the synced
// files; and the player table's calls answering with the status.

import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { folder_file_store } from '@x-tech-laboratories/x-app/node_file_store'
import { NullEngine } from '@x-tech-laboratories/x-app/playback'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { create_scanner, files_methods, gmbrc_preview } from '../src/services/files.ts'
import { create_player, player_methods } from '../src/services/player.ts'
import { create_playlist } from '../src/shared/library/playlists.ts'
import { fresh_db, type TestDb } from './sqlite.ts'

let dir: string
let db: TestDb
let emitted: { event: string; data: unknown }[]
let writes: number

// A tiny but parseable FLAC: signature, STREAMINFO with an md5, then padding and the audio.
function flac(md5: string, audio: Buffer): Buffer {
  const streaminfo = Buffer.alloc(34)
  streaminfo.writeUInt16BE(4096, 0)
  streaminfo.writeUInt16BE(4096, 2)
  Buffer.from(md5, 'hex').copy(streaminfo, 18)
  return Buffer.concat([Buffer.from('fLaC'), Buffer.from([0x00, 0x00, 0x00, 0x22]), streaminfo, Buffer.from([0x81, 0x00, 0x00, 0x04]), Buffer.alloc(4), audio])
}

function service(options: { back_up?: () => Promise<void>; with_files?: boolean } = {}) {
  const context = {
    database: () => db,
    emit: (event: string, data: unknown) => void emitted.push({ event, data }),
    wrote: () => void writes++,
    back_up: options.back_up ?? (async () => undefined),
    files: options.with_files === false ? null : folder_file_store(join(dir, 'covers'))
  }
  const scanner = create_scanner(context)
  return { scanner, methods: files_methods(context as never, scanner) }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'x-music-files-'))
  db = fresh_db()
  emitted = []
  writes = 0
})

afterEach(async () => {
  db.close()
  await rm(dir, { recursive: true, force: true })
})

describe('music folders', () => {
  it('keeps folders, scans them telling the page how it goes, and records the writes', async () => {
    const { methods } = service()
    const music = join(dir, 'music')
    await mkdir(music)
    await writeFile(join(music, 'a.flac'), flac('0'.repeat(31) + '1', Buffer.alloc(512, 1)))

    await expect(methods.scan_folders()).rejects.toThrow('no music folders')
    const root = methods.add_folder(music)
    expect(methods.list_folders().map((folder) => folder.path)).toEqual([music])

    const report = await methods.scan_folders()

    expect(report.tracks_created).toBe(1)
    expect(writes).toBeGreaterThan(0)
    expect(emitted.map((each) => each.event)).toEqual(expect.arrayContaining(['scan_progress', 'scan_files', 'scan_done']))
    expect(methods.list_folders()[0]!.last_scan).not.toBeNull()
    expect(methods.remove_folder(root.id)).toEqual({ removed: true })
    expect(methods.list_folders()).toEqual([])
  })

  it('runs one scan at a time, cancels one, and waits its turn for a scan nobody asked for by hand', async () => {
    const { scanner, methods } = service()
    const music = join(dir, 'music')
    await mkdir(music)
    for (let index = 0; index < 5; index++) await writeFile(join(music, `${index}.flac`), flac(index.toString(16).padStart(32, '0'), Buffer.alloc(256, index)))
    methods.add_folder(music)

    const first = methods.scan_folders()
    expect(scanner.running()).toBe(true)
    await expect(methods.scan_folders()).rejects.toThrow('already running')
    const queued = scanner.when_free([music])
    expect(methods.cancel_scan()).toEqual({ cancelled: true })
    await first
    await queued
    expect(scanner.running()).toBe(false)
    expect(methods.cancel_scan()).toEqual({ cancelled: false })
  })

  it('clears the library only after a backup, and not when the backup fails', async () => {
    const order: string[] = []
    await service({ back_up: async () => void order.push('backed up') }).methods.clear_library()
    expect(order).toEqual(['backed up'])
    await expect(service({ back_up: async () => { throw new Error('disk full') } }).methods.clear_library()).rejects.toThrow('disk full')
  })
})

describe('other programs\' files', () => {
  it('previews a gmbrc that is not there, or is not one, without writing anything', async () => {
    expect(gmbrc_preview(join(dir, 'gone'))).toMatchObject({ exists: false, songs: 0 })
    await writeFile(join(dir, 'gmbrc'), 'not a gmbrc')
    expect(gmbrc_preview(join(dir, 'gmbrc')).exists).toBe(true)
    expect(service().methods.get_default_gmbrc_path()).toMatch(/gmbrc/)
  })

  it('reads a playlist file into a playlist and writes one back, its format named by the extension', async () => {
    const { methods } = service()
    const music = join(dir, 'music')
    await mkdir(music)
    await writeFile(join(music, 'a.flac'), flac('0'.repeat(31) + '3', Buffer.alloc(512, 3)))
    methods.add_folder(music)
    await methods.scan_folders()
    await writeFile(join(dir, 'road.m3u'), `#EXTM3U\n#PLAYLIST:Road\nmusic/a.flac\nmusic/gone.flac\n`)

    const imported = await methods.import_playlist_file(join(dir, 'road.m3u'))

    expect(imported).toMatchObject({ playlist: { name: 'Road' }, matched: 1, missing: [join(dir, 'music', 'gone.flac')] })
    expect(methods.save_playlist_file(imported.playlist.id, join(dir, 'out.pls'))).toEqual({ written: 1, skipped: 0 })
    expect(await readFile(join(dir, 'out.pls'), 'utf8')).toContain(`File1=${join(music, 'a.flac')}`)
    const empty = create_playlist(db, 'Empty', { track_ids: [] })
    expect(() => methods.save_playlist_file(empty.id, join(dir, 'out.txt'))).toThrow('.m3u')
  })

  it('keeps a track\'s cover with the synced files, and has none to give without them', async () => {
    const music = join(dir, 'music', 'Album')
    await mkdir(music, { recursive: true })
    await writeFile(join(music, 'a.flac'), flac('0'.repeat(31) + '4', Buffer.alloc(512, 4)))
    await writeFile(join(music, 'cover.png'), Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex'))
    const { methods } = service()
    methods.add_folder(join(dir, 'music'))
    await methods.scan_folders()
    const track = (db.prepare('SELECT id FROM tracks').get() as { id: string }).id

    const cover = await methods.cache_cover(track)

    expect(cover.source).toBe('folder')
    expect(await folder_file_store(join(dir, 'covers')).has(cover.name!)).toBe(true)
    expect(await service({ with_files: false }).methods.cache_cover(track)).toEqual({ name: null, source: 'none' })
  })
})

describe('the player table', () => {
  it('answers every call with the status, as the page shows it', async () => {
    const engine = new NullEngine()
    const queue = create_player(() => db, engine)
    const player = player_methods(queue)

    expect(player.queue_tracks(['a', 'b'], 'next').queue).toEqual(['a', 'b'])
    expect(player.move_in_queue(0, 5).queue).toEqual(['b', 'a'])
    expect(player.remove_from_queue(0).queue).toEqual(['a'])
    expect(player.clear_queue().queue).toEqual([])
    expect(player.set_repeat('all').repeat).toBe('all')
    expect(player.set_shuffle(true).shuffle).toBe(true)
    for (const call of [player.toggle_playback, player.play_next, player.play_previous, player.stop_playback]) expect(call().state).toBeDefined()
    expect(player.seek(0).state).toBeDefined()
    expect(player.set_volume(40).state).toBeDefined()
    expect(player.play_track('gone', ['gone'], 0).context_length).toBe(1)
    expect(player.get_player_status().repeat).toBe('all')
    await queue.dispose()
  })
})
