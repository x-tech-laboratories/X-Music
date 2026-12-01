// The desktop app's window: Electron's main process, which shows X-Music and leaves the library and the player to this
// computer's daemon, or the library to the X-Music server chosen under Settings → Connections.

import * as electron from 'electron'
import { run_desktop } from '@x-tech-laboratories/x-app/app/desktop'

import { app } from '../app.ts'

run_desktop(app, electron, {
  main_dir: import.meta.dirname,
  default_size: { width: 1400, height: 900 },
  min_size: { width: 900, height: 560 }
})
