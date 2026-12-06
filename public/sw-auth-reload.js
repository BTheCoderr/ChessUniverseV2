// Imported by the service worker. Reloading a tab from the activate handler
// waits on activation, and activation waits on that reload, so the new worker
// never takes control. Email links are covered by navigateFallbackDenylist
// in vite.config.ts, which sends /auth/ to the network once this worker is active.
