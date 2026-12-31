// Workbox activates only after the complete offline bundle is available.
// Refresh existing pages, including older releases without a page-side listener.
let upgrading = false;
self.addEventListener("install", () => {
  upgrading = Boolean(self.registration.active);
});
self.addEventListener("activate", (event) => {
  if (!upgrading) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        for (const client of windows) {
          if (client.frameType !== "top-level" ||
              !client.url.startsWith(self.registration.scope)) continue;
          // A navigation can itself wait for activation. Do not await it here.
          void client.navigate(client.url).catch(() => {});
        }
      }),
  );
});
