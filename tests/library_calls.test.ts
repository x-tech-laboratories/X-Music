// The library's calls as the base app binds them, the way the page, the server's API and MCP all reach them: each call
// reaches the store, and its arguments arrive in the order the call takes them.

import { beforeEach, describe, expect, it } from 'vitest'

import { app } from '../src/app.ts'
import { create_upserter } from '../src/shared/library/identity.ts'
import { record_history } from '../src/shared/library/history.ts'
import type { PlaylistRow, TrackRow } from '../src/shared/types.ts'
import { fresh_db, type TestDb } from './sqlite.ts'

type Calls = Record<string, (...args: unknown[]) => unknown>

let db: TestDb
let calls: Calls
let so_what: string
let blue: string

const everything = { op: 'and', children: [] }

beforeEach(() => {
  db = fresh_db()
  const upsert = create_upserter(db)
  so_what = upsert({ title: 'So What', album: 'Kind of Blue', artist: 'Miles Davis', length_ms: 1000 }, { uri: '/music/so-what.flac' }, { metadata: true }).track_id
  blue = upsert({ title: 'Blue in Green', album: 'Kind of Blue', artist: 'Miles Davis', length_ms: 2000 }, { uri: '/music/blue.flac' }, { metadata: true }).track_id
  record_history(db)
  calls = app.bind_methods(() => db, () => undefined) as unknown as Calls
})

describe('reading the library', () => {
  it('counts, lists, groups and shows tracks', async () => {
    expect(await calls.get_library_stats!()).toMatchObject({ tracks: 2, media: 2, albums: 1 })

    const titles = (await calls.list_tracks!(everything, [{ field: 'title', direction: 'asc' }], 1, 1) as TrackRow[]).map((track) => track.title)
    expect(titles).toEqual(['So What'])

    expect(await calls.list_track_groups!(everything, 'album')).toEqual(expect.arrayContaining([expect.objectContaining({ count: 2 })]))
    expect(await calls.get_track!(so_what)).toMatchObject({ id: so_what })
  })

  it('rates tracks', async () => {
    await calls.set_rating!([so_what], 80)
    expect(await calls.get_track!(so_what)).toMatchObject({ statistics: expect.objectContaining({ rating: 80 }) })
  })
})

describe('playlists', () => {
  it('makes, fills, orders, renames and deletes a playlist', async () => {
    const list = await calls.create_playlist!('Favourites', [so_what]) as PlaylistRow
    await calls.add_to_playlist!(list.id, [blue])
    await calls.move_in_playlist!(list.id, [blue], so_what)
    expect(await calls.get_playlist_order!(list.id)).toEqual([blue, so_what])

    await calls.remove_from_playlist!(list.id, [so_what])
    expect(await calls.get_playlist_order!(list.id)).toEqual([blue])

    expect((await calls.rename_playlist!(list.id, 'Late night') as PlaylistRow[]).map((row) => row.name)).toEqual(['Late night'])
    expect(await calls.list_playlists!()).toHaveLength(1)
    expect(await calls.delete_playlist!(list.id)).toEqual([])
  })

  it('saves a filter as a smart playlist', async () => {
    const smart = await calls.create_playlist!('Miles', undefined, { field: 'artist', op: 'contains', value: 'Miles' }) as PlaylistRow
    expect(smart.kind).toBe('smart')
  })
})

describe('duplicates, merges and history', () => {
  it('previews, merges and undoes a merge, and lists it among the recent ones', async () => {
    expect(await calls.list_duplicates!(['tags'], 5000, 10)).toEqual(expect.any(Array))
    expect(await calls.get_merge_preview!([so_what, blue])).toBeTruthy()

    const merged = await calls.merge_tracks!([so_what, blue], so_what) as { batch_id: string }
    expect(await calls.get_library_stats!()).toMatchObject({ tracks: 1 })
    expect((await calls.list_recent_merges!(5) as { batch_id: string }[]).map((entry) => entry.batch_id)).toContain(merged.batch_id)

    await calls.undo_merge!(merged.batch_id)
    expect(await calls.get_library_stats!()).toMatchObject({ tracks: 2 })
  })

  it('lists a track\'s versions and restores one', async () => {
    await calls.set_rating!([so_what], 40)
    const versions = await calls.list_versions!(so_what) as { id: string }[]
    expect(versions.length).toBeGreaterThan(0)
    expect(await calls.list_recent_versions!(10)).toEqual(expect.any(Array))

    await calls.restore_version!(versions.at(-1)!.id)
    expect(await calls.get_track!(so_what)).toMatchObject({ id: so_what })
  })
})

describe('a page playing on its own', () => {
  it('gets the track and file to play, and keeps each play and skip', async () => {
    expect(await calls.get_player_track!(so_what)).toMatchObject({ id: so_what, title: 'So What' })
    expect(await calls.get_playable_media!(so_what)).toMatchObject({ uri: '/music/so-what.flac' })

    await calls.record_play!(so_what, 1_000)
    await calls.record_skip!(blue, 2_000)
    const counts = db.prepare('SELECT id, play_count, skip_count FROM tracks ORDER BY title').all()
    expect(counts).toEqual([
      { id: blue, play_count: 0, skip_count: 1 },
      { id: so_what, play_count: 1, skip_count: 0 }
    ])
  })
})
