// Exercises the real mpv backend against the real library, because everything upstream of it is
// already covered by the fake engine and a failure here would be invisible to those tests.

import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { has_live_library, open_live_copy } from './live.ts'

import { MpvEngine, find_mpv } from '@x-tech-laboratories/x-app/mpv'
import { create_player } from '../src/services/player.ts'

const mpv = (await find_mpv(process.env.X_MUSIC_MPV)) ?? undefined

describe.runIf(has_live_library() && mpv)('playback against the real library', () => {
  it('loads a real track and the position advances', async () => {
    const db = open_live_copy('x-music-play-check.db')

    const row = db.prepare(`
      SELECT t.id, t.title, m.uri, COUNT(m.id) AS files
      FROM tracks t JOIN media m ON m.track_id = t.id
      WHERE m.present = 1 GROUP BY t.id ORDER BY files DESC LIMIT 1`).get() as
      { id: string; title: string; uri: string; files: number }

    console.log(`  track ${row.id} "${row.title}" — ${row.files} file(s)`)
    console.log(`  uri: ${row.uri}`)
    console.log(`  exists on disk: ${existsSync(row.uri)}`)

    const engine = new MpvEngine({ binary: mpv })
    const player = create_player(() => db, engine, { replay_gain: 'track' })

    const states: string[] = []
    player.subscribe((e, p) => {
      if (e === 'status') states.push((p as { state: string }).state)
    })

    await player.set_volume(0)
    await player.play_track(row.id)

    // Poll rather than sleep a fixed amount: mpv start-up is slower when the whole suite is running in parallel, and a fixed wait turns that into a flake.
    const deadline = Date.now() + 15_000
    while (Date.now() < deadline) {
      const s = player.status()
      if (s.position_ms > 0 || s.error) break
      await new Promise((r) => setTimeout(r, 250))
    }

    const s = player.status()
    console.log(`  state=${s.state} position=${s.position_ms}ms duration=${s.duration_ms}ms`)
    console.log(`  states seen: ${[...new Set(states)].join(', ')}`)
    if (s.error) console.log(`  error: ${s.error}`)

    expect(s.error).toBeUndefined()
    expect(s.state).toBe('playing')
    expect(s.position_ms).toBeGreaterThan(0)

    await player.dispose()
    db.close()
  }, 30_000)

  it('starts up without deadlocking, and accepts load options', async () => {
    const engine = new MpvEngine({ binary: mpv })
    const seen: string[] = []
    engine.subscribe((e, p) => {
      if (e === 'state') seen.push((p as { state: string }).state)
    })

    // Start-up used to hang here: the setup commands waited on the promise start-up itself resolves. A timeout rather than a hang is the point of this assertion.
    await engine.set_volume(0)

    const db = open_live_copy('x-music-play-check.db')
    const uri = (db.prepare('SELECT uri FROM media WHERE present = 1 LIMIT 1').get() as
      { uri: string }).uri

    // Options go in mpv's options slot, not its index slot; the wrong slot is 'invalid parameter'.
    await engine.load(uri, { start_in_milliseconds: 5000, gain_in_decibels: -6 })
    await new Promise((r) => setTimeout(r, 800))

    expect(seen).toContain('playing')
    await engine.dispose()
    db.close()
  }, 20_000)
})
