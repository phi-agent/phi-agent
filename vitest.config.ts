import { defineConfig } from "vitest/config";

// Die Standard-Suite ist hermetisch: kein Netz, kein Browser, keine
// Zeitzone, kein Zufall. Nur so taugt sie als Tor vor einem Publish.
//
// Live-Tests brauchen Playwright samt Chromium und eine echte URL — die
// laufen über `npm run test:live`, nicht hier.
export default defineConfig({
	test: {
		include: [".pi/extensions/**/*.test.ts"],
		exclude: ["**/node_modules/**", "**/live-integration.test.ts"],
	},
});
