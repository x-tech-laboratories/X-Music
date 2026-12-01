// The hosts' log: records by scope at the levels X_MUSIC_LOG sets, such as "warn,play:debug", written to stderr, which
// the desktop's daemon log and the server's journal keep.

import { create_logger, format_record, parse_level_spec, type Logger } from '@x-tech-laboratories/x-app/log'

const levels = parse_level_spec(process.env.X_MUSIC_LOG)

export function logger(scope: string): Logger {
  return create_logger(scope, levels, (record) => process.stderr.write(`${format_record(record)}\n`))
}
