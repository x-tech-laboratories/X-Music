// Starts the page on whichever host it runs: the desktop app, a browser on the X-Music server, or the phone app.

import './app.css'
import { render_app } from '@x-tech-laboratories/x-app/app/web/app_page'

import app_icon from '../../resources/icon.svg'
import { app } from '../app.ts'
import { pages, use_chrome } from './pages.tsx'
import { music_settings } from './views/settings.tsx'

await render_app({ app, pages, brand_icon: app_icon, default_page: 'library', general_settings: music_settings, use_chrome })
