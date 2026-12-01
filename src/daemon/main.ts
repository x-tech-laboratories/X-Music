// Starts the desktop app's daemon on the database and socket the window names, with this computer's music folders, its
// player and Picard, and ends the process once it stops.

import { run_daemon } from '@x-tech-laboratories/x-app/app/daemon'

import { app } from '../app.ts'
import { daemon_services } from './services.ts'

await run_daemon(app, process.env, { services: daemon_services() })
