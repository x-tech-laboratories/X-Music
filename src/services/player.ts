// The library as X-App's play queue reads it on a computer that has the files: a track as the player shows it, the best
// of its files that is really there, why one cannot play, and each play or skip kept. The queue itself, with repeat,
// shuffle and when a listen counts, is X-App's (play_queue); the desktop's daemon runs it on mpv.

// ── Imports ──────────────────────────────────────────────────────────────────

import { existsSync } from 'node:fs'

import { PlayQueue, type PlayQueueSource } from '@x-tech-laboratories/x-app/play_queue'
import type { PlaybackEngine } from '@x-tech-laboratories/x-app/playback'
import type { SqlDatabase } from '@x-tech-laboratories/x-app/sql'

import type { PlayerMethods } from '../shared/api.ts'
import { count_play, count_skip, get_player_track, has_any_file, list_playable_files, set_file_present } from '../shared/library/plays.ts'
import type { PlayerMedia, PlayerTrack } from '../shared/types.ts'

// ── The source ───────────────────────────────────────────────────────────────

export interface LibrarySourceOptions {
  // How ReplayGain is applied; 'off' leaves the file alone.
  replay_gain?: 'off' | 'track' | 'album'
  preamp_db?: number
  // Runs after the source writes to the library, such as a counted play, so the history and the pages hear of it.
  after_write?: () => void
  // Whether a file is on this computer; the disk is asked unless set.
  exists?: (path: string) => boolean
}

// The best file that is really there. A library imported from elsewhere, or scanned before a drive was unplugged, has
// rows whose files have gone, and handing one to mpv only says "loading failed"; so each is checked, and the library
// corrects itself as it plays: a file found gone is marked missing, one found back is marked present.
export function best_file(database: SqlDatabase, track_id: string, options: LibrarySourceOptions = {}): PlayerMedia | null {
  const exists = options.exists ?? existsSync
  const mode = options.replay_gain ?? 'off'
  for (const row of list_playable_files(database, track_id)) {
    if (!exists(row.uri)) {
      if (row.present === 1) set_file_present(database, row.id, false)
      continue
    }
    if (row.present === 0) set_file_present(database, row.id, true)
    const gain = mode === 'track' ? row.track_gain : mode === 'album' ? row.album_gain : null
    return { id: row.id, uri: row.uri, start_ms: row.start_ms, end_ms: row.end_ms, gain_db: gain === null ? null : gain + (options.preamp_db ?? 0) }
  }
  return null
}

export function library_source(database: () => SqlDatabase, options: LibrarySourceOptions = {}): PlayQueueSource<PlayerTrack> {
  const wrote = () => options.after_write?.()
  return {
    track: (id) => get_player_track(database(), id),
    media: (id) => best_file(database(), id, options),
    // "Never had a file" and "the file is gone" are told apart, since the fix differs.
    missing: (id) => has_any_file(database(), id)
      ? 'The file for this track is missing. Rescan its folder, or reconnect the drive it is on.'
      : 'This track has no file. It is in the library, but nothing plays it.',
    played: (id, at) => {
      count_play(database(), id, at)
      wrote()
    },
    skipped: (id, at) => {
      count_skip(database(), id, at)
      wrote()
    }
  }
}

// ── The table ────────────────────────────────────────────────────────────────

// The player host table's calls on a queue, each answering with the status as it is once the call is made.
export function player_methods(queue: PlayQueue<PlayerTrack>): PlayerMethods {
  const status = () => queue.status()
  const then_status = (work: () => unknown) => {
    void Promise.resolve().then(work).catch(() => undefined)
    return status()
  }
  return {
    get_player_status: status,
    play_track: (track_id, context, index) => {
      if (context) queue.set_context(context, index ?? -1)
      return then_status(() => queue.play_track(track_id, index ?? -1))
    },
    toggle_playback: () => then_status(() => queue.toggle()),
    play_next: () => then_status(() => queue.next(true)),
    play_previous: () => then_status(() => queue.previous()),
    stop_playback: () => then_status(() => queue.stop()),
    seek: (position_ms) => then_status(() => queue.seek(position_ms)),
    set_volume: (volume) => then_status(() => queue.set_volume(volume)),
    queue_tracks: (track_ids, position) => {
      queue.enqueue(track_ids, position ?? 'end')
      return status()
    },
    remove_from_queue: (index) => {
      queue.dequeue(index)
      return status()
    },
    move_in_queue: (index, to_index) => {
      queue.move_in_queue(index, to_index)
      return status()
    },
    clear_queue: () => {
      queue.clear_queue()
      return status()
    },
    set_repeat: (mode) => {
      queue.set_repeat(mode)
      return status()
    },
    set_shuffle: (on) => {
      queue.set_shuffle(on)
      return status()
    }
  }
}

export function create_player(database: () => SqlDatabase, engine: PlaybackEngine, options: LibrarySourceOptions & { on_error?: (error: unknown) => void } = {}): PlayQueue<PlayerTrack> {
  return new PlayQueue(library_source(database, options), engine, options.on_error ? { on_error: options.on_error } : {})
}
