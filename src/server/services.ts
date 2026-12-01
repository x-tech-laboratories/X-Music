// The server's services and routes: its music folders, scanned like a desktop's, and the stream of their files that a
// browser or a phone plays in an <audio> element, through a link the server signs (X-App's media links).

// ── Imports ──────────────────────────────────────────────────────────────────

import { resolve, sep } from 'node:path'

import type { AppRoutes, HostContext, HostServices } from '@x-tech-laboratories/x-app/app/services'
import { send_file_ranges } from '@x-tech-laboratories/x-app/server/file_ranges'
import type { SqlDatabase } from '@x-tech-laboratories/x-app/sql'

import { first_row } from '../shared/library/database.ts'
import { enabled_root_paths } from '../shared/library/store.ts'
import { create_scanner, files_methods } from '../services/files.ts'

// ── Streaming ────────────────────────────────────────────────────────────────

export const stream_prefix = '/api/stream/'

// The path of a file of the library's on this server, by its media id, and only when it lies inside one of the
// server's music folders, so a stream can never reach any other file on the server.
export function streamable_path(database: SqlDatabase, media_id: string): string | null {
  const row = first_row<{ uri: string }>(database, "SELECT uri FROM media WHERE id = ? AND kind = 'file'", media_id)
  if (!row) return null
  const path = resolve(row.uri)
  const inside = enabled_root_paths(database).some((root) => {
    const folder = resolve(root)
    return path.startsWith(folder.endsWith(sep) ? folder : `${folder}${sep}`)
  })
  return inside ? path : null
}

// GET /api/stream/<media id>: the file, with ranges, to anyone signed in, a media link included.
export const server_routes: AppRoutes = {
  media_prefixes: [stream_prefix],
  register: (server, services) => {
    server.route<{ Params: { media_id: string } }>({
      method: ['GET', 'HEAD'],
      url: `${stream_prefix}:media_id`,
      handler: async (request, reply) => {
        const database = (services().own as { database?: () => SqlDatabase } | undefined)?.database
        if (!database) return reply.code(503).type('text/plain').send('X-Music is still starting; try again in a moment.')
        const path = streamable_path(database(), request.params.media_id)
        if (!path) return reply.code(404).type('text/plain').send('That file is not in one of the server\'s music folders.')
        return send_file_ranges(request, reply, path)
      }
    })
  }
}

// ── Services ─────────────────────────────────────────────────────────────────

export function server_services(): (context: HostContext) => HostServices {
  return (context) => {
    const scanner = create_scanner(context)
    return {
      tables: { library_files: { methods: files_methods(context, scanner) } },
      // The stream route reads the database through here, once the services have started.
      own: { database: context.database },
      stop: () => void scanner.cancel()
    }
  }
}
