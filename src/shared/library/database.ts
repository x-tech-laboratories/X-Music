// What every part of the library store shares: new ids and the few SQL helpers the store's raw queries need; typed
// queries on a connection come from X-Libs' drizzle_of.

// ── Imports ──────────────────────────────────────────────────────────────────

import { derived_id } from '@x-tech-laboratories/x-app/derived_ids'
import { sql } from '@x-tech-laboratories/x-app/drizzle'
import type { SqlDatabase, SqlValue } from '@x-tech-laboratories/x-app/sql'

import { albums, tracks } from './schema.ts'

// ── Ids ──────────────────────────────────────────────────────────────────────

// A new id that every device can make on its own without clashing.
export function new_id(): string {
  return crypto.randomUUID()
}

// The ids of rows two devices may make at once, such as a genre or an album a scan meets on the desktop and on the
// server before they sync: worked out from what the row is, so both make the same row.
export { derived_id } from '@x-tech-laboratories/x-app/derived_ids'

export const value_id = (field_id: number, value: string): string => derived_id('value', field_id, value)
export const album_id_for = (match_key: string): string => derived_id('album', match_key)
export const media_id_for = (uri: string, subtrack_index: number): string => derived_id('media', uri, subtrack_index)
// A track a file brings in, named after that file, so two devices scanning it make the one track.
export const track_id_for = (uri: string, subtrack_index: number): string => derived_id('track', uri, subtrack_index)
export const play_id = (track_id: string, at: number, kind: number): string => derived_id('play', track_id, at, kind)
export const artwork_id_for = (album_id: string | null, track_id: string): string => derived_id('artwork', album_id === null ? `track:${track_id}` : `album:${album_id}`)

// ── Queries ──────────────────────────────────────────────────────────────────

// The name of a track's album, as a column beside the track's own.
export const album_name = sql<string | null>`(SELECT ${albums.name} FROM ${albums} WHERE ${albums.id} = ${tracks.album_id})`

// How many rows a write changed.
export const changes = (result: { changes: number | bigint }): number => Number(result.changes)

// One question mark per value, for an IN list.
export function placeholders(values: readonly unknown[]): string {
  return values.map(() => '?').join(', ')
}

// Rows of a raw query, typed by the caller.
export function all_rows<Row>(database: SqlDatabase, query: string, ...params: SqlValue[]): Row[] {
  return database.prepare(query).all(...params) as Row[]
}

// The first row of a raw query, or undefined.
export function first_row<Row>(database: SqlDatabase, query: string, ...params: SqlValue[]): Row | undefined {
  return database.prepare(query).get(...params) as Row | undefined
}

// The changes a raw write made.
export function run(database: SqlDatabase, query: string, ...params: SqlValue[]): number {
  return Number(database.prepare(query).run(...params).changes)
}

// Bytes as lowercase hex, without Node's Buffer.
export function to_hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
