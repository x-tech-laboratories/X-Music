// @vitest-environment jsdom
// X-Music's own sections of Settings: Picard on the desktop app, and the library's contents with clearing it. The base
// draws the rest (Appearance, history, Sync, Backups, the MCP server) and tests it itself.

import '@x-tech-laboratories/x-app/web/react/test_stubs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Dialogs } from '@x-tech-laboratories/x-app/web/react/dialog'
import { SettingsPage } from '@x-tech-laboratories/x-app/web/react/layout'

import { music_settings } from '../src/web/views/settings.tsx'
import { results } from '../src/web/stores/library.ts'
import { install_bridge, type Call } from './bridge.ts'

let saved: [string, unknown][] = []

function show(settings: Record<string, unknown> = {}): void {
  const set_setting = async (key: string, value: unknown): Promise<void> => void saved.push([key, value])
  render(<><SettingsPage categories={[{ heading: 'General', sections: music_settings({ settings, set_setting }) }]} /><Dialogs /></>)
}

beforeEach(() => {
  install_bridge()
  saved = []
})

afterEach(() => {
  cleanup()
  results.update((before) => ({ ...before, stats: null }))
})

describe('settings sections', () => {
  it('offers Picard and the library on the desktop app', () => {
    show()

    const outline = screen.getByRole('navigation', { name: 'Settings sections' })
    expect(within(outline).getAllByRole('link').map((link) => link.textContent)).toEqual(['MusicBrainz Picard', 'Library', 'History'])
  })

  it('leaves Picard and clearing out of a browser that works on a server', () => {
    install_bridge({}, { desktop: false })
    show()

    expect(screen.queryByText('MusicBrainz Picard')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear library…' })).toBeNull()
  })

  it('shows what the library holds', () => {
    results.update((before) => ({ ...before, stats: { tracks: 1200, media: 1300, albums: 90, missing: 0, total_ms: 3_600_000, schema_version: 1 } }))
    show()

    expect(screen.getByText(/1,200 tracks/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Clear library…' })).toBeTruthy()
  })

  it('clears the library only once the dialog is confirmed', async () => {
    let cleared = 0
    install_bridge({ 'clear_library': () => { cleared += 1; return { cleared: true } } })
    show()

    fireEvent.click(screen.getByRole('button', { name: 'Clear library…' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('Removes every track, album, playlist, rating and play')
    expect(dialog.textContent).toContain('your music files are not touched')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(cleared).toBe(0)

    fireEvent.click(screen.getByRole('button', { name: 'Clear library…' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear library' }))

    await waitFor(() => expect(cleared).toBe(1))
  })
})

describe('history', () => {
  it('keeps changes for the base\'s days, a year unless set, and saves a change', async () => {
    show({ history_days: 90 })

    const field = screen.getByDisplayValue('90')
    expect(field.getAttribute('aria-label')).toBe('Keep changes for')
    fireEvent.change(field, { target: { value: '30' } })
    fireEvent.blur(field)

    await waitFor(() => expect(saved).toEqual([['history_days', 30]]))
  })
})

describe('picard settings', () => {
  it('says which Picard it uses and saves a path and the rescan switch', async () => {
    const calls: Call[] = install_bridge({
      'set_picard_settings': (changes: { path?: string; rescan?: boolean }) => ({ path: changes.path ?? '', rescan: changes.rescan ?? true, found: changes.path ? null : '/usr/bin/picard' })
    })
    show()

    expect(await screen.findByText(/Using \/usr\/bin\/picard\./)).toBeTruthy()

    fireEvent.click(screen.getByRole('switch', { name: 'Read files again when Picard closes' }))
    await waitFor(() => expect(calls.find((call) => call.channel === 'set_picard_settings')?.args).toEqual([{ rescan: false }]))

    fireEvent.change(screen.getByRole('textbox', { name: 'Picard program' }), { target: { value: '/opt/picard ' } })
    await waitFor(() => expect(screen.getByText(/There is no program at this path\./)).toBeTruthy())
    expect((screen.getByRole('textbox', { name: 'Picard program' }) as HTMLInputElement).value).toBe('/opt/picard ')
  })

  it('says so when Picard is not on PATH', async () => {
    install_bridge({ 'get_picard_setup': { path: '', rescan: true, found: null } })
    show()

    expect(await screen.findByText(/Picard was not found on PATH/)).toBeTruthy()
  })
})
