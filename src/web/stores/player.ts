// What plays, as the page shows it, from one of two players with the same queue: the desktop's, mpv in this computer's
// daemon playing its own files, which the page follows through the player table and its events; or, in a browser or on
// the phone, the page's own, X-App's play queue on an <audio> element streaming the server's files. Either way the
// position moves on between ticks here, so the seek bar runs smoothly without a tick every frame.

// ── Imports ──────────────────────────────────────────────────────────────────

import { page } from '@x-tech-laboratories/x-app/app/web/page'
import { PlayQueue, type PlayQueueSource } from '@x-tech-laboratories/x-app/play_queue'
import { AudioEngine } from '@x-tech-laboratories/x-app/web/audio_engine'
import { describe_call_error } from '@x-tech-laboratories/x-app/web/errors'
import { toast } from '@x-tech-laboratories/x-app/web/react/toasts'
import { create_store } from '@x-tech-laboratories/x-app/web/store'

import type { PlayerMethods } from '../../shared/api.ts'
import type { PlayerStatus, PlayerTrack, RepeatMode } from '../../shared/types.ts'
import { ipc, on_music_event, player_table } from '../lib/ipc.ts'

// ── State ────────────────────────────────────────────────────────────────────

export const player_status = create_store<PlayerStatus | null>(null)

// Redrawn at a steady pace, since both the player and the local clock move it.
export const player_position = create_store(0, { coalesce_in_milliseconds: 250 })

let last_tick_at = 0

function apply(status: PlayerStatus): void {
  player_status.set(status)
  player_position.set(status.position_ms)
  last_tick_at = performance.now()
}

function tick(position_ms: number, duration_ms: number | null): void {
  player_position.set(position_ms)
  last_tick_at = performance.now()
  // Replacing the status redraws everything that reads it, so only when the duration moved.
  const status = player_status.get()
  if (status && duration_ms !== null && duration_ms !== status.duration_ms) player_status.set({ ...status, duration_ms })
}

// ── The page's own player ────────────────────────────────────────────────────

// Where the server streams a file of the library from, for the <audio> element.
export const stream_path = (media_id: string): string => `/api/stream/${encodeURIComponent(media_id)}`

// The library as the page's own queue reads it, through the host's calls, each file streamed from the server.
export function streaming_source(): PlayQueueSource<PlayerTrack> {
  return {
    track: (id) => ipc('get_player_track', id),
    media: async (id) => {
      const media = await ipc('get_playable_media', id)
      if (!media || !page().media_src) return null
      return { ...media, uri: await page().media_src!(stream_path(media.id)) }
    },
    missing: async () =>
      page().media_src ? 'The server has no file for this track.' : 'This device cannot play the music; open X-Music in the desktop app or from its server.',
    played: async (id, at) => void (await ipc('record_play', id, at)),
    skipped: async (id, at) => void (await ipc('record_skip', id, at))
  }
}

// The page's own player answers the player table's calls itself, so the rest of the page drives either alike.
export function page_player(queue: PlayQueue<PlayerTrack>): PlayerMethods {
  const status = () => queue.status()
  const then_status = async (work: () => Promise<unknown>) => {
    await work()
    return status()
  }
  return {
    get_player_status: status,
    play_track: (track_id, context, index) => {
      if (context) queue.set_context(context, index ?? -1)
      return then_status(() => queue.play_track(track_id, index ?? -1)) as never
    },
    toggle_playback: () => then_status(() => queue.toggle()) as never,
    play_next: () => then_status(() => queue.next(true)) as never,
    play_previous: () => then_status(() => queue.previous()) as never,
    stop_playback: () => then_status(() => queue.stop()) as never,
    seek: (position_ms) => then_status(() => queue.seek(position_ms)) as never,
    set_volume: (volume) => then_status(() => queue.set_volume(volume)) as never,
    queue_tracks: (track_ids, position) => (queue.enqueue(track_ids, position ?? 'end'), status()),
    remove_from_queue: (index) => (queue.dequeue(index), status()),
    move_in_queue: (index, to_index) => (queue.move_in_queue(index, to_index), status()),
    clear_queue: () => (queue.clear_queue(), status()),
    set_repeat: (mode) => (queue.set_repeat(mode), status()),
    set_shuffle: (on) => (queue.set_shuffle(on), status())
  }
}

// ── Choosing ─────────────────────────────────────────────────────────────────

type Driver = { [Name in keyof PlayerMethods]: (...args: Parameters<PlayerMethods[Name]>) => Promise<PlayerStatus> }

let driver: Driver | null = null
let initialised = false
let own_queue: PlayQueue<PlayerTrack> | null = null

// The desktop's player where this page reaches one, and the page's own otherwise, made once.
function start_driver(): { driver: Driver; stop: () => void } {
  const table = player_table()
  if (table) {
    const stop_status = on_music_event('player_status', apply)
    const stop_position = on_music_event('player_position', (position) => tick(position.position_ms, position.duration_ms))
    return { driver: table as unknown as Driver, stop: () => (stop_status(), stop_position()) }
  }
  own_queue ??= new PlayQueue(streaming_source(), new AudioEngine(), {
    on_error: (error) => toast(`A play was not kept: ${describe_call_error(error)}`, { tone: 'bad' })
  })
  const stop = own_queue.subscribe((event, payload) => {
    if (event === 'status') apply(payload as PlayerStatus)
    else tick((payload as { position_ms: number }).position_ms, (payload as { duration_ms: number | null }).duration_ms)
  })
  const methods = page_player(own_queue)
  const promised = Object.fromEntries(Object.entries(methods).map(([name, method]) => [name, async (...args: unknown[]) => (method as (...given: unknown[]) => unknown)(...args)]))
  return { driver: promised as Driver, stop }
}

// Every call answers with the new status; a failed call says so in a toast rather than going unseen.
async function act<Name extends keyof Driver>(name: Name, ...args: Parameters<Driver[Name]>): Promise<void> {
  // A call before init, such as from a view drawn on its own, goes to the player it reaches now.
  driver ??= (player_table() as unknown as Driver | null) ?? start_driver().driver
  const current = driver
  if (!initialised) driver = null
  try {
    apply(await (current[name] as (...given: unknown[]) => Promise<PlayerStatus>)(...args))
  } catch (error) {
    toast(`Playback failed: ${describe_call_error(error)}`, { tone: 'bad' })
  }
}

function init(): () => void {
  const started = start_driver()
  driver = started.driver
  initialised = true
  void refresh()
  // Between ticks, the clock moves on here rather than asking the player every frame.
  const timer = setInterval(() => {
    if (player_status.get()?.state !== 'playing') return
    const elapsed = performance.now() - last_tick_at
    if (elapsed > 0 && elapsed < 2000) player_position.set(player_position.get() + elapsed)
    last_tick_at = performance.now()
  }, 250)
  return () => {
    started.stop()
    clearInterval(timer)
    driver = null
    initialised = false
  }
}

function refresh(): Promise<void> {
  return act('get_player_status')
}

// ── Actions ──────────────────────────────────────────────────────────────────

export const player = {
  init,
  refresh,
  play_track: (track_id: string, context?: string[], index?: number) => act('play_track', track_id, context, index),
  toggle: () => act('toggle_playback'),
  next: () => act('play_next'),
  previous: () => act('play_previous'),
  stop: () => act('stop_playback'),
  seek: (milliseconds: number) => {
    player_position.set(milliseconds)
    return act('seek', milliseconds)
  },
  set_volume: (volume: number) => act('set_volume', volume),
  enqueue: (track_ids: string[], position: 'end' | 'next' = 'end') => act('queue_tracks', track_ids, position),
  dequeue: (index: number) => act('remove_from_queue', index),
  move_in_queue: (index: number, to_index: number) => act('move_in_queue', index, to_index),
  clear_queue: () => act('clear_queue'),
  set_repeat: (mode: RepeatMode) => act('set_repeat', mode),
  set_shuffle: (on: boolean) => act('set_shuffle', on),
  // Reads the playing track again, such as after its rating changed.
  reload: (track_ids: readonly string[]) => (own_queue ? own_queue.reload_track(track_ids) : refresh()),

  // Read-only views of the stores, for the widgets that read them in place.
  status_changes: player_status.watch,
  position_changes: player_position.watch,
  get status(): PlayerStatus | null {
    return player_status.get()
  },
  get position_ms(): number {
    return player_position.get()
  },
  get playing(): boolean {
    return player_status.get()?.state === 'playing'
  },
  get current_id(): string | null {
    return player_status.get()?.track?.id ?? null
  }
}
