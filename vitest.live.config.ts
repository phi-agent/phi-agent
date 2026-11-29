import { defineConfig } from "vitest/config";

// Nur die Live-Tests: Playwright gegen echte URLs. Vorher einmal
// `npx playwright install chromium` laufen lassen.
export default defineConfig({
	test: {
		include: [".pi/extensions/**/live-integration.test.ts"],
		testTimeout: 60_000,
	},
});
