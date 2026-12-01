// The window: the views and the player with its lists in the sidebar, the current view beside them, after gmusicbrowser's "Lists, Library & Context".

import { Fragment, useEffect, useState } from 'react'
import { Shell, use_route } from '@x-tech-laboratories/x-app/web/react/shell'
import { use_shortcuts } from '@x-tech-laboratories/x-app/web/react/shortcuts'
import { Split } from '@x-tech-laboratories/x-app/web/react/split'
import { use_watch } from '@x-tech-laboratories/x-app/web/react/watch'
import { use_pref } from '@x-tech-laboratories/x-app/web/react/prefs'
import { one_of } from '@x-tech-laboratories/x-app/web/prefs'
import { format_duration } from '@x-tech-laboratories/x-app/durations'
import { format_count, plural } from '@x-tech-laboratories/x-app/web/format'
import type { AppInfo } from '../shared/types.ts'
import app_icon from '../../resources/icon.svg'
import { ipc } from './lib/types.ts'
import { log, page_log } from './lib/log.ts'
import { theme } from './lib/theme.ts'
import { library } from './stores/library.ts'
import { player } from './stores/player.ts'
import { PlayerBlock } from './widgets/PlayerBlock.tsx'
import { focus_search } from './widgets/SongList.tsx'
import { TabbedLists } from './widgets/TabbedLists.tsx'
import { DuplicatesView } from './views/DuplicatesView.tsx'
import { FoldersView } from './views/FoldersView.tsx'
import { HistoryView } from './views/HistoryView.tsx'
import { ImportView } from './views/ImportView.tsx'
import { LibraryView } from './views/LibraryView.tsx'
import { view_href, view_labels, view_of, views, type ViewId } from './views/routes.ts'
import { SettingsView, type Density } from './views/SettingsView.tsx'
import { listen_for_picard } from './widgets/picard.tsx'

// ============================================================================
// Shortcuts
// ============================================================================

const SEEK_STEP_IN_MILLISECONDS = 10_000

const seek_by = (step: number): void => {
  const duration = player.status?.duration_ms ?? null
  if (duration === null) return
  void player.seek(Math.min(duration, Math.max(0, player.position_ms + step)))
}

// ============================================================================
// Status bar
// ============================================================================

function StatusBar() {
  use_watch(library.data)
  const stats = library.stats
  if (library.error) return <span className="tone-bad">{library.error}</span>
  if (!stats) return null
  return (
    <>
      <span>{plural(stats.tracks, 'track')}</span>
      <span>{plural(stats.media, 'file')}</span>
      <span>{plural(stats.albums, 'album')}</span>
      {stats.missing > 0 && <span className="tone-warn">{format_count(stats.missing)} missing</span>}
      <span>{format_duration(stats.total_ms / 1000, { largest_unit: 'days' })}</span>
    </>
  )
}

// ============================================================================
// App
// ============================================================================

export function App() {
  const [info, set_info] = useState<AppInfo | null>(null)
  const [density, set_density] = use_pref<Density>('x-music.pref.density', 'normal', one_of('compact', 'normal', 'comfortable'))
  const route = use_route()
  const view = view_of(route.parts)

  useEffect(() => {
    const stop_player = player.init()
    // A change an AI client made through the MCP server shows as if made here.
    const stop_changes = window.xMusicEvents.on('changed', () => void library.refresh())
    const stop_picard = listen_for_picard()
    void boot()

    return () => {
      page_log.stop()
      stop_player()
      stop_changes()
      stop_picard()
    }
  }, [])

  async function boot(): Promise<void> {
    await page_log.start()
    log.debug('renderer booting')
    set_info(await ipc('get_app_info'))
    await library.refresh()
  }

  useEffect(() => {
    document.documentElement.setAttribute('data-density', density)
  }, [density])

  useEffect(() => {
    document.title = `${view_labels[view]} · X-Music`
  }, [view])

  use_shortcuts([
    { keys: 'ctrl+space', run: () => void player.toggle() },
    { keys: 'alt+arrowright', run: () => void player.next() },
    { keys: 'alt+arrowleft', run: () => void player.previous() },
    { keys: 'shift+arrowright', run: () => seek_by(SEEK_STEP_IN_MILLISECONDS) },
    { keys: 'shift+arrowleft', run: () => seek_by(-SEEK_STEP_IN_MILLISECONDS) },
    { keys: 'mod+f', run: focus_search },
    { keys: '/', run: focus_search }
  ])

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

  return (
    <Shell
      brand="X-Music"
      brand_icon={app_icon}
      brand_href={view_href('library')}
      views={views}
      active={view}
      sidebar={sidebar}
      sidebar_width={{ default_width: 420, min: 280, max: 720, storage_key: 'x-music.sidebar-width' }}
      theme={theme}
      settings={{ href: view_href('settings') }}
      status_bar={<StatusBar />}
      main_class={view === 'library' ? 'fill' : undefined}
      view_key={view}
      contained
    >
      <Fragment key={view}>{view_content(view, { info, density, on_density: set_density })}</Fragment>
    </Shell>
  )
}

function view_content(view: ViewId, settings: { info: AppInfo | null; density: Density; on_density: (density: Density) => void }) {
  switch (view) {
    case 'library': return <LibraryView />
    case 'folders': return <FoldersView />
    case 'import': return <ImportView />
    case 'duplicates': return <DuplicatesView />
    case 'history': return <HistoryView />
    case 'settings': return <SettingsView {...settings} />
  }
}
