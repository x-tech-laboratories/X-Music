// The page's one way to the host it runs on, whichever that is: the library's calls, the host tables of the computer or
// server holding the music, the desktop app's dialogs, and the events the host's services send. Every view reaches the
// host through ipc and page_ipc, so none of them knows whether it runs in the desktop app, a browser or the phone.

// ── Imports ──────────────────────────────────────────────────────────────────

import { calls, host_table, page } from '@x-tech-laboratories/x-app/app/web/page'
import type { DataChange } from '@x-tech-laboratories/x-app/app/protocol'
import type { Client } from '@x-tech-laboratories/x-app/electron/bridge'
import { playlist_extensions } from '@x-tech-laboratories/x-app/playlist_files'

import type { MusicMethods } from '../../app.ts'
import { files_api, player_api, type FilesMethods, type PicardMethods, type PlayerMethods } from '../../shared/api.ts'
import type { MusicEvents, PicardSettings } from '../../shared/types.ts'

// ── Calls ────────────────────────────────────────────────────────────────────

type Table = MusicMethods & FilesMethods & PlayerMethods
export type ApiName = keyof Table & string
type Answer<Name extends ApiName> = Awaited<ReturnType<Table[Name]>>

// The music folders' calls on this host, or null where the viewer cannot reach them, such as a browser of someone who
// is not the server's admin, or a phone.
export const files = (): Client<FilesMethods> | null => host_table<FilesMethods>('library_files')
// The desktop's own player, or null where the page plays on its own <audio> element.
export const player_table = (): Client<PlayerMethods> | null => host_table<PlayerMethods>('player')
export const picard = (): Client<PicardMethods> | null => host_table<PicardMethods>('picard')

function table_for(name: string): Record<string, (...args: unknown[]) => Promise<unknown>> {
  if (Object.hasOwn(files_api, name)) {
    const table = files()
    if (!table) throw new Error('The music folders are kept by the computer or server that has the files; sign in there as its admin.')
    return table as never
  }
  if (Object.hasOwn(player_api, name)) {
    const table = player_table()
    if (!table) throw new Error('This device plays the music itself.')
    return table as never
  }
  return calls() as never
}

// A call on the library, the music folders or the desktop's player, by name.
export function ipc<Name extends ApiName>(name: Name, ...args: Parameters<Table[Name]>): Promise<Answer<Name>> {
  return table_for(name)[name]!(...args) as Promise<Answer<Name>>
}

// ── The desktop's own ────────────────────────────────────────────────────────

const playlist_kinds = [
  { name: 'M3U playlist', extensions: ['m3u8', 'm3u'] },
  { name: 'PLS playlist', extensions: ['pls'] },
  { name: 'XSPF playlist', extensions: ['xspf'] }
]

function desktop() {
  const desktop = page().desktop
  if (!desktop) throw new Error('This needs the desktop app.')
  return desktop
}

function picard_table(): Client<PicardMethods> {
  const table = picard()
  if (!table) throw new Error('Picard is run from the desktop app on the computer that has the files.')
  return table
}

// What only the desktop app's own window does: the system's dialogs, the file manager and Picard. A dialog is offered
// only where the host's files are this computer's own.
export const page_ipc = {
  can_pick: (): boolean => page().desktop !== undefined && page().daemon_is_here === true,
  pick_folder: (current = ''): Promise<string | null> => desktop().pick_folder(current),
  pick_gmbrc_file: (current: string): Promise<string | null> => desktop().pick_file({ title: 'Choose a gmusicbrowser configuration file', current }),
  pick_program: (title: string): Promise<string | null> => desktop().pick_file({ title }),
  pick_playlist_file: (): Promise<string | null> =>
    desktop().pick_file({ title: 'Import a playlist', kinds: [{ name: 'Playlists', extensions: Object.keys(playlist_extensions) }] }),
  pick_playlist_save_path: (name: string): Promise<string | null> =>
    desktop().pick_save_path(`${name.replace(/[\\/:*?"<>|]/g, '_')}.m3u8`, { title: 'Export a playlist', folder: 'music', kinds: playlist_kinds }),
  show_in_folder: async (uri: string): Promise<{ revealed: boolean }> => {
    await desktop().show_in_folder(uri)
    return { revealed: true }
  },
  get_picard_setup: () => picard_table().get_picard_setup(),
  set_picard_settings: (changes: Partial<PicardSettings>) => picard_table().set_picard_settings(changes),
  tag_with_picard: (track_ids: string[]) => picard_table().tag_with_picard(track_ids),
  import_playlist_file: (path: string) => ipc('import_playlist_file', path),
  save_playlist_file: (playlist_id: string, path: string) => ipc('save_playlist_file', playlist_id, path),
  // A track's cover as the page shows it: found and kept with the library by the host, then shown from the synced files.
  cache_cover: async (track_id: string): Promise<{ url: string | null; source: string }> => {
    const table = files()
    const found = table ? await table.cache_cover(track_id) : await cover_named(track_id)
    const src = found.name && page().file_src ? await page().file_src!(found.name) : ''
    return { url: src === '' ? null : src, source: found.source }
  }
}

// The cover the library already names for a track, for a viewer who cannot ask the host to look for one.
async function cover_named(track_id: string): Promise<{ name: string | null; source: string }> {
  const details = await ipc('get_track', track_id)
  return { name: details?.cover_hash ?? null, source: details?.cover_hash ? 'found' : 'none' }
}

// ── Events ───────────────────────────────────────────────────────────────────

// One of the events the host's services send, such as a scan's progress; returns what stops listening.
export function on_music_event<Name extends keyof MusicEvents>(name: Name, listener: (data: MusicEvents[Name]) => void): () => void {
  return page().on_event?.(name, (data) => listener(data as MusicEvents[Name])) ?? (() => undefined)
}

// Whenever the library changed somewhere else: another page, another device, or a program through MCP.
export function on_library_change(listener: (change: DataChange | null) => void): () => void {
  return page().on_change(listener)
}
