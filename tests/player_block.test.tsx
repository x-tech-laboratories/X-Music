// @vitest-environment jsdom
// The player: its transport as labelled icon buttons, shuffle and repeat as pressed toggles, the seek bar, and a failure the listener can read and retry.

import '@x-tech-laboratories/x-app/web/react/test_stubs'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Toasts } from '@x-tech-laboratories/x-app/web/react/toasts'
import { describe_keys } from '@x-tech-laboratories/x-app/web/react/shortcuts'
import type { PlayerStatus } from '../src/shared/types.ts'
import { player, player_position, player_status } from '../src/web/stores/player.ts'
import { PlayerBlock } from '../src/web/widgets/PlayerBlock.tsx'
import { record_calls } from './calls.ts'

const idle: PlayerStatus = {
  state: 'paused', track: null, media: null, position_ms: 0, duration_ms: 200_000, volume: 80,
  repeat: 'off', shuffle: false, queue: [], context_length: 0, context_index: -1
}

const track = { id: 'track-7', title: 'Morning Tone', artist: 'Example Band', album: 'First Light', length_ms: 30_000, rating: null }

afterEach(() => {
  cleanup()
  player_status.set(null)
  player_position.set(0)
})

describe('player block', () => {
  it('fills the seek bar up to the playing position', () => {
    record_calls()
    player_status.set({ ...idle, track })
    player_position.set(50_000)

    render(<PlayerBlock />)

    const seek = screen.getByRole('slider', { name: 'Seek' })
    expect(seek.style.getPropertyValue('--range-progress')).toBe('25%')
  })

  it('draws the transport as buttons named by label alone, with no emoji', () => {
    record_calls()
    player_status.set({ ...idle, state: 'playing', track })

    render(<PlayerBlock />)

    for (const name of ['Previous', 'Stop', 'Pause', 'Next', 'Shuffle', 'Repeat']) {
      expect(screen.getByRole('button', { name }).textContent).toBe('')
    }
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull()
  })

  it('names each transport button\'s shortcut as X-Libs writes keys', () => {
    record_calls()
    player_status.set({ ...idle, state: 'playing', track })

    render(<PlayerBlock />)

    expect(screen.getByRole('button', { name: 'Previous' }).getAttribute('title')).toBe(`Previous (${describe_keys('alt+arrowleft')})`)
    expect(screen.getByRole('button', { name: 'Pause' }).getAttribute('title')).toBe(`Pause (${describe_keys('ctrl+space')})`)
    expect(screen.getByRole('button', { name: 'Next' }).getAttribute('title')).toBe(`Next (${describe_keys('alt+arrowright')})`)
  })

  it('shows shuffle and repeat as pressed toggles and cycles repeat', async () => {
    const calls = record_calls({ 'set_repeat': (mode: unknown) => ({ ...idle, repeat: mode }) })
    player_status.set({ ...idle, shuffle: true, repeat: 'all' })

    render(<PlayerBlock />)

    expect(screen.getByRole('button', { name: 'Shuffle' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Repeat all' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Repeat this track' }).getAttribute('aria-pressed')).toBe('true'))
    expect(calls.find((call) => call.channel === 'set_repeat')?.args).toEqual(['one'])
  })

  it('shows a failed start as an alert with Try again, which plays again', async () => {
    const calls = record_calls({ 'toggle_playback': { ...idle, state: 'playing', track } })
    player_status.set({ ...idle, state: 'error', track, error: 'mpv did not answer within 10 seconds' })

    render(<PlayerBlock />)

    expect(screen.getByRole('alert').textContent).toContain('mpv did not answer within 10 seconds')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(calls.some((call) => call.channel === 'toggle_playback')).toBe(true)
  })

  it('says so in a toast when a call fails, with no unhandled rejection', async () => {
    record_calls({ 'play_next': () => { throw new Error("Error invoking remote method 'play_next': Error: the player is gone") } })
    player_status.set(idle)

    render(<><PlayerBlock /><Toasts /></>)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Next' })) })

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Playback failed: the player is gone'))
  })

  it('rates the playing track from its stars', async () => {
    const recorded = record_calls()
    player_status.set({ ...idle, state: 'playing', track: { ...track, rating: 40 } })

    render(<PlayerBlock />)
    expect(screen.getByRole('slider', { name: 'Rating of the playing track' }).getAttribute('aria-valuetext')).toBe('2 stars')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '5 stars' })) })

    expect(recorded.find((call) => call.channel === 'set_rating')?.args).toEqual([['track-7'], 100])
  })

  it('says so in a toast when a rating cannot be changed', async () => {
    record_calls({ 'set_rating': () => { throw new Error("Error invoking remote method 'set_rating': Error: the library is locked") } })
    player_status.set({ ...idle, state: 'playing', track })

    render(<><PlayerBlock /><Toasts /></>)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '3 stars' })) })

    expect(await screen.findByText('Could not change the rating: the library is locked')).toBeTruthy()
  })

  it('shows no length or rating when nothing is playing', () => {
    record_calls()
    player_status.set(idle)

    render(<PlayerBlock />)

    expect(screen.getByRole('slider', { name: 'Seek' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getAllByText('0:00')).toHaveLength(2)
    expect(screen.getByText('Nothing playing')).toBeTruthy()
  })

  it('calls a playing track with no title an untitled track, not nothing playing', () => {
    record_calls()
    player_status.set({ ...idle, state: 'playing', track: { ...track, title: null } })

    render(<PlayerBlock />)

    expect(screen.getByText('Untitled track')).toBeTruthy()
    expect(screen.queryByText('Nothing playing')).toBeNull()
  })

  it('keeps the store readable through the player module', () => {
    player_status.set({ ...idle, state: 'playing', track })

    expect(player.playing).toBe(true)
    expect(player.current_id).toBe('track-7')
  })
})
