// What a page test's document lacks under jsdom: X-App's popover and dialog stubs, matchMedia and the DOM matchers.
// Node tests have no window, so each part waits for one.

import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

if (typeof window !== 'undefined') {
  await import('@x-tech-laboratories/x-app/web/react/test_stubs')
  if (!window.matchMedia) {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false, media: query, onchange: null, addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn()
      }))
    })
  }
}
