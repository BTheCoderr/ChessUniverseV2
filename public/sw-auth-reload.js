// Runs inside the service worker. The previously published worker serves a
// cached app shell for every navigation, including password-reset links, and
// that shell has no listener of its own. Once this worker activates it reloads
// only those old tabs. A tab that already loaded this site answers the ping
// and is left alone, so a tap on Continue is not interrupted.
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    await Promise.all(windows.map(async (client) => {
      let path = "";
      try {
        path = new URL(client.url).pathname.replace(/\/+$/, "");
      } catch {
        return;
      }
      if (path !== "/auth/confirm" || !client.navigate) return;
      const current = await new Promise((resolve) => {
        const timer = setTimeout(() => {
          self.removeEventListener("message", onMessage);
          resolve(false);
        }, 500);
        function onMessage(message) {
          if (message.source && message.source.id === client.id && message.data === "auth-confirm-current") {
            clearTimeout(timer);
            self.removeEventListener("message", onMessage);
            resolve(true);
          }
        }
        self.addEventListener("message", onMessage);
        client.postMessage("auth-confirm-ping");
      });
      if (!current) await client.navigate(client.url);
    }));
  })());
});
