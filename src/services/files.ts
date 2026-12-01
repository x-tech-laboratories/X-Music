// The music folders and files of the computer or server that has them, as the library_files host table answers: the
// folders it scans, a scan telling the page how it goes, gmusicbrowser's gmbrc and playlist files read from its disk,
// playlist files written to it, covers found in or beside the files, and clearing the library after a backup.

// ── Imports ──────────────────────────────────────────────────────────────────

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'

import type { HostContext } from '@x-tech-laboratories/x-app/app/services'
import { name_from_path, playlist_format, read_playlist_file, write_playlist_file } from '@x-tech-laboratories/x-app/playlist_files'
import type { SqlDatabase } from '@x-tech-laboratories/x-app/sql'

import type { FilesMethods } from '../shared/api.ts'
import { import_gmbrc } from '../shared/import/gmb_import.ts'
import { default_gmbrc_path, parse_gmbrc } from '../shared/import/gmbrc.ts'
import { export_entries, import_playlist_entries } from '../shared/library/playlists.ts'
import { add_root, clear_library, enabled_root_paths, list_roots, mark_roots_scanned, remove_root } from '../shared/library/store.ts'
import type { FileResult, GmbPreview, ScanReport } from '../shared/types.ts'
import { resolve_artwork } from './artwork.ts'
import { scan_roots } from './scan.ts'

// ── Scanning ─────────────────────────────────────────────────────────────────

export interface Scanner {
  // Scans the folders and single files given, one scan at a time, telling the page how it goes.
  run: (roots: readonly string[], files?: readonly string[]) => Promise<ScanReport>
  // Waits for a scan already running, then runs this one; for scans nobody asked for by hand, such as Picard's.
  when_free: (roots: readonly string[], files?: readonly string[]) => Promise<ScanReport>
  running: () => boolean
  cancel: () => boolean
}

export function create_scanner(context: Pick<HostContext, 'database' | 'emit' | 'wrote'>): Scanner {
  let signal: { aborted: boolean } | null = null
  let current: Promise<ScanReport> | null = null

  async function run(roots: readonly string[], files: readonly string[] = []): Promise<ScanReport> {
    const mine = { aborted: false }
    signal = mine
    // One event per file would flood the page, so files go in batches.
    let pending: FileResult[] = []
    const flush = (): void => {
      if (pending.length === 0) return
      context.emit('scan_files', pending)
      pending = []
    }
    const scanning = scan_roots(context.database(), roots, {
      files,
      signal: mine,
      on_progress: (progress) => context.emit('scan_progress', progress),
      on_file: (result) => {
        pending.push(result)
        if (pending.length >= 40) flush()
      }
    })
    current = scanning
    try {
      const report = await scanning
      flush()
      context.wrote()
      context.emit('scan_done', report)
      return report
    } finally {
      signal = null
      current = null
    }
  }

  return {
    run,
    when_free: async (roots, files = []) => {
      while (current) await current.catch(() => undefined)
      return run(roots, files)
    },
    running: () => signal !== null,
    cancel: () => {
      if (signal) signal.aborted = true
      return signal !== null
    }
  }
}

// ── The table ────────────────────────────────────────────────────────────────

// What gmusicbrowser's file holds, read without writing anything, so an import's counts are seen first.
export function gmbrc_preview(path: string): GmbPreview {
  const empty = { path, songs: 0, saved_filters: 0, saved_lists: 0, play_history_entries: 0, unmapped_columns: [] }
  if (!existsSync(path)) return { ...empty, exists: false }
  try {
    const data = parse_gmbrc(readFileSync(path, 'utf8'))
    return {
      path,
      exists: true,
      version: data.version,
      base_folder: data.base_folder,
      songs: data.songs.length,
      saved_filters: data.saved_filters.length,
      saved_lists: data.saved_lists.length,
      play_history_entries: data.songs.reduce((total, song) => total + song.play_history.length, 0),
      unmapped_columns: data.unmapped_columns
    }
  } catch (error) {
    return { ...empty, exists: true, error: (error as Error).message }
  }
}

// Each write is kept in the track history and told to every page, as a call's would be.
function writing<Result>(context: Pick<HostContext, 'wrote'>, work: () => Result): Result {
  const result = work()
  if (result instanceof Promise) return result.finally(() => context.wrote()) as Result
  context.wrote()
  return result
}

export function files_methods(context: HostContext, scanner: Scanner): FilesMethods {
  const database = (): SqlDatabase => context.database()
  return {
    list_folders: () => list_roots(database()),
    add_folder: (path) => add_root(database(), path),
    remove_folder: (folder_id) => {
      remove_root(database(), folder_id)
      return { removed: true }
    },
    scan_folders: async () => {
      if (scanner.running()) throw new Error('a scan is already running')
      const roots = enabled_root_paths(database())
      if (roots.length === 0) throw new Error('no music folders are set up here')
      const report = await scanner.run(roots)
      mark_roots_scanned(database(), Date.now())
      return report
    },
    cancel_scan: () => ({ cancelled: scanner.cancel() }),
    get_default_gmbrc_path: () => default_gmbrc_path(homedir(), process.platform),
    get_gmbrc_preview: (path) => gmbrc_preview(path),
    import_gmbrc: (path, statistics, labels, playlists) =>
      writing(context, () => import_gmbrc(database(), parse_gmbrc(readFileSync(path, 'utf8')), {
        ...(statistics === undefined ? {} : { statistics }), ...(labels === undefined ? {} : { labels }), ...(playlists === undefined ? {} : { playlists })
      })),
    // Clearing replaces the whole library, so it is backed up first, and the clear is refused if that fails.
    clear_library: async () => {
      await context.back_up()
      writing(context, () => clear_library(database()))
      return { cleared: true }
    },
    import_playlist_file: async (path) => {
      const file = read_playlist_file(await readFile(path, 'utf8'), path)
      return writing(context, () => import_playlist_entries(database(), file.name ?? name_from_path(path), file.entries))
    },
    save_playlist_file: (playlist_id, path) => {
      const format = playlist_format(path)
      if (!format) throw new Error('a playlist file ends in .m3u, .m3u8, .pls or .xspf')
      const { name, entries, skipped } = export_entries(database(), playlist_id)
      writeFileSync(path, write_playlist_file(format, name, entries))
      return { written: entries.length, skipped }
    },
    cache_cover: async (track_id) => {
      if (!context.files) return { name: null, source: 'none' }
      const art = await writing(context, () => resolve_artwork(database(), track_id, context.files!))
      return { name: art.hash, source: art.source }
    }
  }
}
