// Vite registers the worker on load. Also check when returning to a
// standalone app or reconnecting, without blocking offline startup.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  let checking = false;
  const check = async () => {
    if (checking || document.hidden || !navigator.onLine) return;
    checking = true;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.active && !registration.installing)
        await registration.update();
    } catch {
      // A failed update leaves the current offline bundle intact.
    } finally {
      checking = false;
    }
  };
  window.addEventListener("pageshow", check);
  window.addEventListener("online", check);
  document.addEventListener("visibilitychange", check);
}
