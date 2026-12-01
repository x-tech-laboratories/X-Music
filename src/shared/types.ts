// The shapes X-Music's calls take and give, shared by every host and the page. Types the library store owns are declared
// there and only named here, so each has one declaration.

import type { PlayQueueStatus, RepeatMode } from '@x-tech-laboratories/x-app/play_queue'

export type { DetailMedia, TrackDetails } from './library/details.ts'
export type { DuplicateGroup, DuplicateMember, DuplicateReason } from './library/duplicates.ts'
export type { TrackSnapshot, TrackState } from './library/history.ts'
export type { FieldOption, MergeEntry, MergePreview, MergeResult, PreviewField, PreviewMedia, Resolution } from './library/merge.ts'
export type { Version, VersionKind } from '@x-tech-laboratories/x-app/history'
export type { RepeatMode }

// ── The library ──────────────────────────────────────────────────────────────

export interface LibraryStats {
  tracks: number
  media: number
  albums: number
  missing: number
  total_ms: number
  schema_version: number
}

export interface TrackRow {
  id: string
  title: string | null
  artist: string | null
  album: string | null
  year: number | null
  track_number: number | null
  length_ms: number | null
  rating: number | null
  play_count: number
}

// A playlist as lists show it: a static one's track count, or a smart one's filter.
export interface PlaylistRow {
  id: string
  name: string
  kind: 'static' | 'smart'
  tracks: number | null
  filter: import('@x-tech-laboratories/x-app/filter').FilterNode | null
}

// One value of a field among the tracks, with how many tracks hold it and their total length.
export interface GroupRow {
  group_id: number | string | null
  label: string | null
  count: number
  total_ms: number
}

export interface QueryRequest {
  filter: import('@x-tech-laboratories/x-app/filter').FilterNode
  sort?: readonly import('@x-tech-laboratories/x-app/filter').SortKey[]
  // At most this many tracks, after skipping `offset` of them.
  limit?: number
  offset?: number
}

// ── Importing and scanning ───────────────────────────────────────────────────

export interface GmbPreview {
  path: string
  exists: boolean
  version?: string
  base_folder?: string
  songs: number
  saved_filters: number
  saved_lists: number
  play_history_entries: number
  unmapped_columns: string[]
  error?: string
}

export interface ImportReport {
  songs_read: number
  tracks_created: number
  tracks_updated: number
  media_matched: number
  media_created: number
  missing_flagged: number
  play_history_rows: number
  playlists_created: number
  saved_filters_found: number
  unmapped_columns: string[]
  notes: string[]
}

export interface Root {
  id: string
  path: string
  enabled: boolean
  slow: boolean
  last_scan: number | null
}

export interface ScanProgress {
  phase: 'walking' | 'reading' | 'finishing'
  found: number
  processed: number
  current_path?: string
}

export type FileOutcome = 'new' | 'matched' | 'moved' | 'unchanged' | 'error' | 'missing'

export interface FileResult {
  path: string
  outcome: FileOutcome
  // Why, for errors; the previous path, for moves.
  detail?: string
  track_id?: string
}

export interface ScanReport {
  files_found: number
  files_read: number
  files_skipped: number
  tracks_created: number
  tracks_matched: number
  moves_detected: number
  marked_missing: number
  errors: { path: string; message: string }[]
  duration_ms: number
}

// ── Playing ──────────────────────────────────────────────────────────────────

export interface PlayerTrack {
  id: string
  title: string | null
  artist: string | null
  album: string | null
  length_ms: number | null
  rating: number | null
}

export interface PlayerMedia {
  id: string
  uri: string
  start_ms: number | null
  end_ms: number | null
  gain_db: number | null
}

// What is playing, the same whether mpv in the desktop's daemon plays it or the page's own <audio> element.
export type PlayerStatus = PlayQueueStatus<PlayerTrack>

export interface PlayerPosition {
  position_ms: number
  duration_ms: number | null
}

// ── Picard ───────────────────────────────────────────────────────────────────

// How X-Music hands tracks to MusicBrainz Picard; an empty path means Picard is looked for on PATH.
export interface PicardSettings {
  path: string
  rescan: boolean
}

// The settings, and the Picard they lead to, or null when there is none.
export interface PicardSetup extends PicardSettings {
  found: string | null
}

export interface PicardHandoff {
  files: number
  skipped: number
  picard: string
}

// What happened once the Picard window X-Music opened was closed.
export interface PicardClosed {
  files: number
  report: ScanReport | null
  error?: string
}

// ── Events ───────────────────────────────────────────────────────────────────

// What a host's services tell the page, by name, through the base's on_event.
export interface MusicEvents {
  scan_progress: ScanProgress
  // Batched, since one message per file would flood the page on a large library.
  scan_files: FileResult[]
  scan_done: ScanReport
  picard_closed: PicardClosed
  player_status: PlayerStatus
  // Throttled; the page moves the position on between them.
  player_position: PlayerPosition
}
