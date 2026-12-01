// X-Music's own settings beside the base's: Picard, and the library's contents with clearing it.

import { useRef, useState } from 'react'
import { confirm_dialog } from '@x-tech-laboratories/x-app/web/react/dialog'
import type { PageSettingsProps } from '@x-tech-laboratories/x-app/app/web/app_page'
import { NumberField, PathInput, Switch } from '@x-tech-laboratories/x-app/web/react/controls'
import { Facts, SettingRow, type SettingsSection } from '@x-tech-laboratories/x-app/web/react/layout'
import { Loaded, use_resource } from '@x-tech-laboratories/x-app/web/react/states'
import { use_watch } from '@x-tech-laboratories/x-app/web/react/watch'
import { toast } from '@x-tech-laboratories/x-app/web/react/toasts'
import { describe_call_error } from '@x-tech-laboratories/x-app/web/errors'
import { format_duration } from '@x-tech-laboratories/x-app/durations'
import { format_count, plural } from '@x-tech-laboratories/x-app/web/format'
import type { PicardSettings, PicardSetup } from '../../shared/types.ts'
import { files, ipc, page_ipc, picard } from '../lib/ipc.ts'
import { library } from '../stores/library.ts'
import { PICARD_WARNING } from '../widgets/picard.tsx'

// ============================================================================
// Library database
// ============================================================================

const CLEAR_LIBRARY_EFFECT = 'Removes every track, album, playlist, rating and play from the library. Your music folders stay listed, and your music files are not touched.'

function clear_library(): void {
  confirm_dialog({
    title: 'Clear the library database?',
    message: CLEAR_LIBRARY_EFFECT,
    confirm_label: 'Clear library',
    busy_label: 'Clearing…',
    danger: true,
    run: async () => {
      await ipc('clear_library')
      await library.refresh()
    }
  })
}

function LibraryDatabase() {
  use_watch(library.data)
  const stats = library.stats
  const contents = stats && [
    plural(stats.tracks, 'track'),
    plural(stats.media, 'file'),
    plural(stats.albums, 'album'),
    format_duration(stats.total_ms / 1000, { largest_unit: 'days' }),
    ...(stats.missing > 0 ? [`${format_count(stats.missing)} missing`] : [])
  ].join(' · ')

  return (
    <>
      <Facts layout="rows" rows={[
        ['Contents', contents]
      ]} />
      {files() && (
        <SettingRow label="Clear library" hint={CLEAR_LIBRARY_EFFECT}>
          <button className="danger" onClick={clear_library}>Clear library…</button>
        </SettingRow>
      )}
    </>
  )
}

// ============================================================================
// History
// ============================================================================

// How long track versions are kept, the base's history_days, saved as it changes; older ones are pruned.
function HistoryKeeping({ days, set_days }: { days: number; set_days: (days: number) => Promise<void> }) {
  const [shown, set_shown] = useState(days)
  async function change(next: number | null): Promise<void> {
    if (next === null || next < 1) return
    const before = shown
    set_shown(next)
    try {
      await set_days(next)
    } catch (error) {
      set_shown(before)
      toast(`Could not change how long changes are kept: ${describe_call_error(error)}`, { tone: 'bad' })
    }
  }
  return (
    <SettingRow label="Keep changes for" hint="Older changes are pruned; each track always keeps its latest.">
      <NumberField label="Keep changes for" bare unit="days" min={1} value={shown} on_change={(next) => void change(next)} />
    </SettingRow>
  )
}

// ============================================================================
// Picard
// ============================================================================

// Where Picard is and whether its files are read again when it closes, each saved as it changes.
function PicardSettingsSection() {
  const loaded = use_resource(() => page_ipc.get_picard_setup(), [])
  const [changed, set_changed] = useState<PicardSetup | null>(null)
  const latest = useRef(0)
  const setup = changed ?? loaded.data ?? null

  // The path is saved on every key, so only the newest answer counts, and the field keeps what was typed.
  async function change(changes: Partial<PicardSettings>): Promise<void> {
    const request = ++latest.current
    if (setup) set_changed({ ...setup, ...changes })
    try {
      const saved = await page_ipc.set_picard_settings(changes)
      if (request === latest.current) set_changed((shown) => ({ ...saved, path: shown?.path ?? saved.path }))
    } catch (error) {
      if (request === latest.current) set_changed(null)
      toast(`Could not change the Picard settings: ${describe_call_error(error)}`, { tone: 'bad' })
    }
  }

  const found_hint = (current: PicardSetup): string => {
    if (current.found) return `Using ${current.found}.`
    return current.path ? 'There is no program at this path.' : 'Picard was not found on PATH; install it, or choose where it is.'
  }

  return (
    <Loaded resource={loaded} lines={2}>
      {() => setup && (
        <>
          <SettingRow label="Picard program" hint={`${found_hint(setup)} Leave empty to look for picard on PATH.`}>
            <PathInput
              label="Picard program"
              value={setup.path}
              placeholder={setup.path ? undefined : setup.found ?? 'picard on PATH'}
              on_change={(path) => void change({ path })}
              pick={() => page_ipc.pick_program('Choose the Picard program')}
            />
          </SettingRow>
          <SettingRow label="Read files again when Picard closes" hint="Picks up Picard's tags, and follows files it renamed or moved.">
            <Switch label="Read files again when Picard closes" checked={setup.rescan} on_change={(rescan) => void change({ rescan })} />
          </SettingRow>
        </>
      )}
    </Loaded>
  )
}

// ============================================================================
// Sections
// ============================================================================

// X-Music's own sections of Settings → General: Picard, on the desktop app working on its own computer's files, and
// the library's contents with clearing it, where the viewer reaches the music folders. The base adds Appearance,
// Sync, Backups, the MCP server and the history's days.
export function music_settings({ settings, set_setting }: PageSettingsProps): SettingsSection[] {
  const sections: SettingsSection[] = []
  if (picard()) sections.push({ id: 'picard', heading: 'MusicBrainz Picard', hint: PICARD_WARNING, content: <PicardSettingsSection /> })
  sections.push({ id: 'library', heading: 'Library', content: <LibraryDatabase /> })
  sections.push({
    id: 'history',
    heading: 'History',
    hint: 'Every change to a track is kept, to look back on or restore under History. Plays and skips are counted, not kept as changes.',
    content: <HistoryKeeping days={Number(settings.history_days ?? 365)} set_days={(days) => set_setting('history_days', days)} />
  })
  return sections
}
