/** Makes the web version installable and usable without a connection. Does nothing in the desktop app. */
export function setupWeb(): void {
  if ('desktop' in window || !import.meta.env.PROD) return;
  for (const [rel, href] of [['manifest', './manifest.webmanifest'], ['icon', './icon.png']]) {
    const link = document.createElement('link');
    link.rel = rel;
    link.href = href;
    document.head.append(link);
  }
  // Without a service worker the application still works, only not offline.
  navigator.serviceWorker?.register('./sw.js').catch(() => {});
}
