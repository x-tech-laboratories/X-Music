// The api_spec other programs read: one description per call, reads marked as reads, and arguments taken by name.

import { describe, expect, it } from 'vitest'
import { input_schema, positional_args, type MethodSpec } from '@x-tech-laboratories/x-app/api_spec'
import { is_read_only } from '@x-tech-laboratories/x-app/app/define'

import { app } from '../src/app.ts'
import { files_api, library_api, picard_api, player_api } from '../src/shared/api.ts'
import { library_feature } from '../src/shared/library/feature.ts'
import type { TrackRow } from '../src/shared/types.ts'
import { add_track, fresh_db } from './sqlite.ts'

// Every call X-Music describes: the library's, the music folders', the player's and Picard's.
const x_music_api = { ...library_api, ...files_api, ...player_api, ...picard_api }
const mcp_instructions = app.instructions

describe('api spec', () => {
  it('describes every call of the library, and every host table call, in a sentence', () => {
    expect(Object.keys(library_api).sort()).toEqual(Object.keys(library_feature.methods).sort())
    for (const spec of Object.values(x_music_api)) expect(spec.description).toMatch(/^[A-Z].*\.$/)
  })

  it('keeps Picard to this computer\'s own window, and lets the local MCP server reach the player', () => {
    expect(app.host_tables.picard!.network).toBe('none')
    expect(app.tables_on('desktop', true)).toEqual(['library_files', 'player', 'plugin_installs'])
    expect(app.tables_on('server', true)).toEqual(['library_files', 'plugin_installs'])
  })

  it('marks only the calls that read as read-only, never a merge, a clear or a restore', () => {
    expect(is_read_only('list_tracks')).toBe(true)
    expect(is_read_only('get_merge_preview')).toBe(true)
    for (const name of ['clear_library', 'merge_tracks', 'undo_merge', 'restore_version', 'remove_folder', 'import_gmbrc']) {
      expect(is_read_only(name)).toBe(false)
    }
  })

  it('marks the calls that delete or overwrite data as destructive, and only those', () => {
    const destructive = Object.entries(x_music_api as Record<string, MethodSpec>).filter(([, spec]) => spec.destructive).map(([name]) => name).sort()
    expect(destructive).toEqual(['clear_library', 'delete_playlist', 'import_gmbrc', 'merge_tracks', 'remove_from_playlist', 'restore_version', 'undo_merge'])
  })

  it('takes a seed on a sort key, so a client can ask for the same shuffle again', () => {
    expect(input_schema(x_music_api.list_tracks)).toMatchObject({ properties: { sort: { items: { properties: { seed: { type: 'integer' } } } } } })
  })

  it('moves a queued track by its place and the place to go to', () => {
    expect(input_schema(x_music_api.move_in_queue)).toMatchObject({ required: ['index', 'to_index'] })
    expect(positional_args(x_music_api.move_in_queue, { to_index: 0, index: 2 })).toEqual([2, 0])
    expect(is_read_only('move_in_queue')).toBe(false)
  })

  it('takes a call\'s arguments by name, in the order the call takes them', () => {
    const merge = x_music_api.merge_tracks

    expect(input_schema(merge)).toMatchObject({ required: ['track_ids', 'survivor_id'] })
    expect(positional_args(merge, { survivor_id: 'track-2', track_ids: ['track-1', 'track-2'] })).toEqual([['track-1', 'track-2'], 'track-2'])
    expect(positional_args(x_music_api.import_gmbrc, { path: '/tmp/gmbrc', playlists: false })).toEqual(['/tmp/gmbrc', undefined, undefined, false])
  })
})

describe('dates on the api', () => {
  it('says dates are Unix milliseconds, as the library stores them', () => {
    expect(mcp_instructions).toMatch(/dates Unix milliseconds/)
    expect(JSON.stringify(input_schema(x_music_api.list_tracks))).toMatch(/dates Unix milliseconds/)
    expect(`${mcp_instructions} ${JSON.stringify(x_music_api)}`).not.toMatch(/Unix seconds/)
  })

  it('lets a client filter by when a track was added, in the unit the spec states', async () => {
    const db = fresh_db()
    const day = 24 * 60 * 60 * 1000
    const now = Date.now()
    const old_track = add_track(db, { title: 'Old', added: now - 30 * day })
    const new_track = add_track(db, { title: 'New', added: now - day })
    const calls = app.bind_methods(() => db, () => undefined) as unknown as Record<string, (...args: unknown[]) => unknown>

    // As MCP makes the call: its arguments by name, put in the call's order.
    const added_after = async (cutoff: number) => calls.list_tracks!(...positional_args(x_music_api.list_tracks, { filter: { field: 'added', op: 'after', value: cutoff } })) as TrackRow[]

    expect((await added_after(now - 7 * day)).map((track) => track.id)).toEqual([new_track])
    expect((await added_after(now - 60 * day)).map((track) => track.id).sort()).toEqual([old_track, new_track].sort())
  })
})
