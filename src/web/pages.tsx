// X-Music's pages on X-App's base app, after gmusicbrowser's "Lists, Library & Context": the library and the pages for
// its folders, imports, duplicates and history in the sidebar's rows, with the player and the lists under them.

// ── Imports ──────────────────────────────────────────────────────────────────

import { useEffect, type ReactNode } from 'react'
import type { AppChrome, AppPage } from '@x-tech-laboratories/x-app/app/web/app_page'
import { format_duration } from '@x-tech-laboratories/x-app/durations'
import { format_count, plural } from '@x-tech-laboratories/x-app/web/format'
import { CopyIcon, DownloadIcon, FolderIcon, HistoryIcon, MusicIcon } from '@x-tech-laboratories/x-app/web/react/icons'
import { use_shortcuts } from '@x-tech-laboratories/x-app/web/react/shortcuts'
import { Split } from '@x-tech-laboratories/x-app/web/react/split'
import { use_watch } from '@x-tech-laboratories/x-app/web/react/watch'

import { on_library_change } from './lib/ipc.ts'
import { library } from './stores/library.ts'
import { player } from './stores/player.ts'
import { DuplicatesView } from './views/DuplicatesView.tsx'
import { FoldersView } from './views/FoldersView.tsx'
import { HistoryView } from './views/HistoryView.tsx'
import { ImportView } from './views/ImportView.tsx'
import { LibraryView } from './views/LibraryView.tsx'
import { listen_for_picard } from './widgets/picard.tsx'
import { PlayerBlock } from './widgets/PlayerBlock.tsx'
import { focus_search } from './widgets/SongList.tsx'
import { TabbedLists } from './widgets/TabbedLists.tsx'

// ── Pages ────────────────────────────────────────────────────────────────────

export const pages: AppPage[] = [
  { id: 'library', label: 'Library', icon: MusicIcon, view: () => <LibraryView /> },
  { id: 'folders', label: 'Folders', icon: FolderIcon, view: () => <FoldersView /> },
  { id: 'import', label: 'Import', icon: DownloadIcon, view: () => <ImportView /> },
  { id: 'duplicates', label: 'Duplicates', icon: CopyIcon, view: () => <DuplicatesView /> },
  { id: 'history', label: 'History', icon: HistoryIcon, view: () => <HistoryView /> }
]

// ── Shortcuts ────────────────────────────────────────────────────────────────

const SEEK_STEP_IN_MILLISECONDS = 10_000

const seek_by = (step: number): void => {
  const duration = player.status?.duration_ms ?? null
  if (duration === null) return
  void player.seek(Math.min(duration, Math.max(0, player.position_ms + step)))
}

// ── Around every page ────────────────────────────────────────────────────────

// What runs as long as the window is open, whichever page shows: the player, the library read again whenever it
// changed somewhere else, Picard's windows followed, and the player's keys.
function Around({ children }: { children: ReactNode }) {
  useEffect(() => {
    const stop_player = player.init()
    const stop_changes = on_library_change(() => void library.refresh())
    const stop_picard = listen_for_picard()
    void library.refresh()
    return () => {
      stop_player()
      stop_changes()
      stop_picard()
    }
  }, [])

  use_shortcuts([
    { keys: 'ctrl+space', label: 'Play or pause', run: () => void player.toggle() },
    { keys: 'alt+arrowright', label: 'Next track', run: () => void player.next() },
    { keys: 'alt+arrowleft', label: 'Previous track', run: () => void player.previous() },
    { keys: 'shift+arrowright', label: 'Seek forward', run: () => seek_by(SEEK_STEP_IN_MILLISECONDS) },
    { keys: 'shift+arrowleft', label: 'Seek back', run: () => seek_by(-SEEK_STEP_IN_MILLISECONDS) },
    { keys: 'mod+f', label: 'Search the library', run: focus_search },
    { keys: '/', label: 'Search the library', run: focus_search }
  ])

  return <>{children}</>
}

// The library's size in the header, or why it could not be read.
function LibraryStatus() {
  use_watch(library.data)
  const stats = library.stats
  if (library.error) return <span className="tone-bad small">{library.error}</span>
  if (!stats) return null
  return (
    <span className="muted small library-status">
      <span>{plural(stats.tracks, 'track')}</span>
      <span>{plural(stats.albums, 'album')}</span>
      {stats.missing > 0 && <span className="tone-warn">{format_count(stats.missing)} missing</span>}
      <span>{format_duration(stats.total_ms / 1000, { largest_unit: 'days' })}</span>
    </span>
  )
}

// ── Chrome ───────────────────────────────────────────────────────────────────

const sidebar = (
  <div className="player-column">
    <Split
      storage_key="x-music.split.vbleft"
      axis="vertical"
      specs={[{ min: 152, max: 320 }, { min: 120, grow: true }]}
      preferred={[196, undefined]}
      panes={[<PlayerBlock key="player" />, <TabbedLists key="lists" />]}
    />
  </div>
)

export function use_chrome(parts: readonly string[]): AppChrome {
  const library_page = (parts[0] ?? 'library') === 'library'
  return {
    sidebar,
    tools: <LibraryStatus />,
    contained: true,
    sidebar_width: { default_width: 420, min: 280, max: 720 },
    ...(library_page ? { main_class: 'fill' } : {}),
    around: (view) => <Around>{view}</Around>
  }
}
