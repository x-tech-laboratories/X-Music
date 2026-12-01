// The page's log: records by scope at the levels X_MUSIC_LOG's page part would set, written to the console, where the
// desktop app's window and a browser's developer tools show them.

import { create_logger, parse_level_spec, format_record } from '@x-tech-laboratories/x-app/log'

const levels = parse_level_spec(undefined)

export function logger(scope: string) {
  return create_logger(`page.${scope}`, levels, (record) => {
    const line = format_record(record)
    if (record.level === 'critical' || record.level === 'error') console.error(line)
    else if (record.level === 'warn') console.warn(line)
    else console.info(line)
  })
}

export const log = logger('renderer')
