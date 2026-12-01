// The desktop daemon's services: this computer's music folders, mpv playing its files, and Picard, plus the covers an
// older X-Music cached in its own folder, kept once with the library's synced files.

// ── Imports ──────────────────────────────────────────────────────────────────

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { on_path, run_program } from '@x-tech-laboratories/x-app/agent/programs'
import type { HostContext, HostServices } from '@x-tech-laboratories/x-app/app/services'
import { logger } from '../services/log.ts'
import { find_mpv, MpvEngine, NullEngine } from '@x-tech-laboratories/x-app/mpv'
import { is_file_name, put_file, type SyncFileStore } from '@x-tech-laboratories/x-app/sync_files'
import type { SqlDatabase } from '@x-tech-laboratories/x-app/sql'

import type { PicardMethods } from '../shared/api.ts'
import { set_picard_settings } from '../shared/library/picard.ts'
import { enabled_root_paths, mark_roots_scanned } from '../shared/library/store.ts'
import { all_rows } from '../shared/library/database.ts'
import { create_scanner, files_methods } from '../services/files.ts'
import { picard_setup, tag_with_picard, type PicardLauncher, type PicardScans } from '../services/picard.ts'
import { create_player, player_methods } from '../services/player.ts'

const log = logger('play')

// ── Older covers ─────────────────────────────────────────────────────────────

// Covers an older X-Music kept in its own cache folder move into the synced files once, each under the same sha256.
export async function adopt_cached_covers(database: SqlDatabase, store: SyncFileStore): Promise<number> {
  let moved = 0
  for (const { hash, path } of all_rows<{ hash: string; path: string }>(database, 'SELECT DISTINCT hash, path FROM artwork WHERE hash IS NOT NULL AND path IS NOT NULL')) {
    if (!is_file_name(hash) || (await store.has(hash))) continue
    if (!existsSync(path)) continue
    if ((await put_file(store, readFileSync(path))) === hash) moved++
  }
  return moved
}

// ── Services ─────────────────────────────────────────────────────────────────

export function daemon_services(env: NodeJS.ProcessEnv = process.env): (context: HostContext) => Promise<HostServices> {
  return async (context) => {
    const database = () => context.database()
    const scanner = create_scanner(context)

    // Without mpv the library still works; only sound is missing, and the player says so at the first play.
    const mpv = await find_mpv(env.X_MUSIC_MPV)
    if (mpv) log.info('playing through mpv', { path: mpv })
    else log.warn('mpv was not found, so nothing plays; install it, or set X_MUSIC_MPV')
    const engine = mpv ? new MpvEngine({ binary: mpv, socket_name: 'x-music-mpv', on_log: (line) => log.debug(`mpv: ${line}`) }) : new NullEngine()
    const queue = create_player(database, engine, { replay_gain: 'track', after_write: () => context.wrote(), on_error: (error) => log.error('a play was not kept', { error: String(error) }) })
    queue.subscribe((event, payload) => context.emit(event === 'status' ? 'player_status' : 'player_position', payload))

    const launcher: PicardLauncher = { on_path, exists: existsSync, run: (argv) => run_program(argv, { stdout: 'drop', stderr: 'drop' }) }
    // Picard's rescans change tracks outside any call, so the scanner records them and tells the pages itself.
    const scans: PicardScans = {
      music_folders: () => enabled_root_paths(database()),
      scan: (targets) => scanner.when_free(targets.folders, targets.files),
      scan_all: async () => {
        const report = await scanner.when_free(enabled_root_paths(database()))
        mark_roots_scanned(database(), Date.now())
        return report
      }
    }
    const picard: PicardMethods = {
      get_picard_setup: () => picard_setup(database(), launcher),
      set_picard_settings: async (changes) => {
        set_picard_settings(database(), changes)
        return picard_setup(database(), launcher)
      },
      tag_with_picard: async (track_ids) => {
        const { closed, ...handoff } = await tag_with_picard(database(), track_ids, launcher, scans)
        void closed.then((outcome) => context.emit('picard_closed', outcome))
        return handoff
      }
    }

    if (context.files) {
      const moved = await adopt_cached_covers(database(), context.files).catch(() => 0)
      if (moved > 0) log.info('kept the older cached covers with the library', { covers: moved, from: join(context.profile, 'artwork') })
    }

    return {
      tables: {
        library_files: { methods: files_methods(context, scanner) },
        player: { methods: player_methods(queue) },
        picard: { methods: picard }
      },
      // The library may have changed under the playing track, such as its rating from another device.
      after_change: () => {
        const playing = queue.status().track
        if (playing) void queue.reload_track([playing.id])
      },
      stop: async () => {
        scanner.cancel()
        // mpv is a process of its own, so it is stopped with the daemon, or after two seconds if it does not answer.
        await Promise.race([queue.dispose(), new Promise((resolve) => setTimeout(resolve, 2000))])
      }
    }
  }
}
