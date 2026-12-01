// Starts the X-Music web server on the database the config names, with the server's music folders, and the stream of
// their files a browser or a phone plays.

import { run_server } from '@x-tech-laboratories/x-app/app/server'

import { app } from '../app.ts'
import { server_routes, server_services } from './services.ts'

await run_server(app, { web_folder: new URL('../../out/web', import.meta.url), services: server_services(), routes: server_routes })
