// A track's cover art at one of Halon's cover sizes, found by the host and shown from the library's synced files, held
// blank while it is found, or a music note when there is none. The picture is drawn at the size's width.

import { Cover, cover_source } from '@x-tech-laboratories/x-app/web/react/media'
import { Icon, MusicIcon } from '@x-tech-laboratories/x-app/web/react/icons'
import { use_resource } from '@x-tech-laboratories/x-app/web/react/states'
import { page_ipc } from '../lib/ipc.ts'

export type CoverSize = 'small' | 'medium' | 'large'

// alt names the cover to screen readers; it is left empty beside a title that already names the track.
export function TrackCover({ track_id, size, alt = '' }: { track_id: string | null; size: CoverSize; alt?: string }) {
  const art = use_resource(
    async () => (track_id === null ? null : (await page_ipc.cache_cover(track_id)).url),
    [track_id, size],
    { enabled: track_id !== null }
  )

  return <Cover size={size} alt={alt} src={cover_source(art)} placeholder={<Icon icon={MusicIcon} size="large" />} />
}
