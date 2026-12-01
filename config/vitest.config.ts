// X-App's test preset with X-Music's benchmarks and coverage floor, which only rises. Tests run in Node unless a file
// asks for a page's document (`// @vitest-environment jsdom`); tests/setup.ts adds what jsdom lacks. The preset is
// spread rather than merged, since merging would add the preset's coverage of all of src/ to X-Music's own.

import { defineConfig } from "vitest/config";
import { vitest_config } from "@x-tech-laboratories/x-app/config/vitest";

const preset = vitest_config();

export default defineConfig({
  ...preset,
  test: {
    ...preset.test,
    setupFiles: ["./tests/setup.ts"],
    benchmark: { include: ["bench/**/*.bench.ts"] },
    coverage: {
      ...preset.test?.coverage,
      // The library and the hosts' own work; the page is tested through its views but not held to the floor.
      include: ["src/shared/**", "src/services/**"],
      thresholds: {
        autoUpdate: (new_threshold) => Math.floor(new_threshold),
        lines: 95,
        functions: 93,
        branches: 82,
        statements: 93,
      },
    },
  },
});
