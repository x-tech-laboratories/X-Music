// @vitest-environment jsdom
// The page's own player, in a browser or on the phone: the library read through the host's calls, each file streamed
// from the server through media_src, and each listen kept with the host's calls.

import { describe, expect, it } from 'vitest'

import { stream_path, streaming_source } from '../src/web/stores/player.ts'
import { install_bridge } from './bridge.ts'

const media = { id: 'media 1', uri: '/Storage/Files/Music/a.flac', start_ms: null, end_ms: null, gain_db: -3 }

describe('the page\'s own player', () => {
  it('streams each file from the server, by its media id', async () => {
    const calls = install_bridge({ get_playable_media: media, get_player_track: { id: 't1', title: 'So What', artist: null, album: null, length_ms: 1000, rating: null } }, { desktop: false })
    const source = streaming_source()

    expect(stream_path('media 1')).toBe('/api/stream/media%201')
    expect(await source.media('t1')).toEqual({ ...media, uri: 'api/stream/media%201' })
    expect(await source.track('t1')).toMatchObject({ title: 'So What' })
    await source.played('t1', 5)
    await source.skipped('t1', 6)
    expect(calls.filter((call) => call.channel.startsWith('record_')).map((call) => [call.channel, ...call.args])).toEqual([['record_play', 't1', 5], ['record_skip', 't1', 6]])
  })

  it('says why a track cannot play when the server has no file for it', async () => {
    install_bridge({ get_playable_media: null }, { desktop: false })
    const source = streaming_source()

    expect(await source.media('t1')).toBeNull()
    expect(await source.missing('t1')).toBe('The server has no file for this track.')
  })
})
