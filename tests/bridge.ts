// A stand-in for the host the page runs on, so a rendered test can mount the whole window without a daemon or a server:
// the library's calls, the desktop's host tables (music folders, player, Picard) and dialogs, and its events, each
// call recorded by name and answered from a table a test may override.

import { set_page_api } from '@x-tech-laboratories/x-app/app/web/page'
import type { PageApi } from '@x-tech-laboratories/x-app/app/protocol'

import { files_api, picard_api, player_api } from '../src/shared/api.ts'
import type { LibraryStats, PlayerStatus } from '../src/shared/types.ts'

export const empty_stats: LibraryStats = { tracks: 0, media: 0, albums: 0, missing: 0, total_ms: 0, schema_version: 1 }

const idle_status: PlayerStatus = {
  state: 'idle', track: null, media: null, position_ms: 0, duration_ms: null, volume: 80,
  repeat: 'off', shuffle: false, queue: [], context_length: 0, context_index: -1
}

// What each call answers unless a test overrides it; a function answer gets the call's arguments and may throw to make the call fail.
const defaults: Record<string, unknown> = {
  get_library_stats: empty_stats,
  list_tracks: [],
  list_track_groups: [],
  list_playlists: [],
  list_folders: [],
  get_default_gmbrc_path: '',
  get_player_status: idle_status,
  list_versions: [],
  list_recent_versions: [],
  list_recent_merges: [],
  get_settings: { history_days: 365 },
  get_picard_setup: { path: '', rescan: true, found: '/usr/bin/picard' },
  cache_cover: { name: null, source: 'none' },
  pick_folder: null,
  pick_file: null,
  pick_save_path: null
}

type Listener = (payload: unknown) => void

let listeners = new Map<string, Set<Listener>>()

// Sends one of the host's events to whatever the page listens with.
export function emit_event(event: string, payload: unknown): void {
  for (const listener of listeners.get(event) ?? []) listener(payload)
}

export interface Call {
  channel: string
  args: unknown[]
}

export interface BridgeOptions {
  // Whether the page works on this computer's own daemon, which has the music folders, the player and Picard; true
  // unless set. False is a browser or a phone on a server, which plays the music itself.
  desktop?: boolean
}

// Sets the page's host as the desktop app's daemon would, and gives back every call made through it in order.
export function install_bridge(answers: Record<string, unknown> = {}, options: BridgeOptions = {}): Call[] {
  const desktop = options.desktop !== false
  const table = { ...defaults, ...answers }
  const calls: Call[] = []
  listeners = new Map()
  const answer = (channel: string) => async (...args: unknown[]) => {
    calls.push({ channel, args })
    const given = table[channel]
    return typeof given === 'function' ? (given as (...args: unknown[]) => unknown)(...args) : given
  }
  // Any name answers, as a host's whole table of calls does.
  const client = (): Record<string, (...args: unknown[]) => Promise<unknown>> => new Proxy({}, { get: (_, name) => (typeof name === 'string' ? answer(name) : undefined) })
  const of = (spec: object) => Object.fromEntries(Object.keys(spec).map((name) => [name, answer(name)]))
  set_page_api({
    host: desktop ? 'desktop' : 'web',
    calls: client() as PageApi['calls'],
    device: null,
    backups: null,
    tables: desktop ? { library_files: of(files_api), player: of(player_api), picard: of(picard_api) } : {},
    ...(desktop ? { desktop: of({ pick_folder: 0, pick_file: 0, pick_save_path: 0, show_in_folder: 0 }) as never, daemon_is_here: true } : {}),
    file_src: async (name) => `x-music-file://${name}`,
    media_src: async (path) => path.replace(/^\//, ''),
    on_change: (listener) => {
      const set = listeners.get('changed') ?? new Set<Listener>()
      listeners.set('changed', set.add(listener as Listener))
      return () => set.delete(listener as Listener)
    },
    on_event: (event, listener) => {
      const set = listeners.get(event) ?? new Set<Listener>()
      listeners.set(event, set.add(listener))
      return () => set.delete(listener)
    }
  })
  return calls
}
