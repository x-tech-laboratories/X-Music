// X-App's test preset in a page's document, with X-Music's coverage floor, which only rises.

import { defineConfig, mergeConfig } from "vitest/config";
import { vitest_config } from "@x-tech-laboratories/x-app/config/vitest";

export default mergeConfig(
  vitest_config(),
  defineConfig({
    test: {
      // The page's tests draw it, so every test has a document; tests/setup.ts adds what jsdom lacks.
      environment: "jsdom",
      globals: true,
      setupFiles: ["./tests/setup.ts"],
      coverage: {
        thresholds: {
          autoUpdate: (new_threshold) => Math.floor(new_threshold),
          lines: 0,
          statements: 0,
          functions: 0,
          branches: 0,
        },
      },
    },
  }),
);
