// ANNÉES-Erweiterung · Brücke zu années.de: übernimmt Verbindung, Schalter und Gegenwert von der Website.
(() => {
  const VERSION = chrome.runtime.getManifest().version;
  const announce = async () => {
    const s = await chrome.runtime.sendMessage({ type: "state" });
    window.postMessage({ type: "annees:ext", version: VERSION, enabled: s?.enabled !== false, connected: !!s?.connected }, location.origin);
  };
  window.addEventListener("message", e => {
    if (e.source !== window || e.origin !== location.origin || !e.data) return;
    const d = e.data;
    if (d.type === "annees:hello") announce();
    if (d.type === "annees:pass") {
      const ok = d.pass && /^[A-Za-z0-9_-]{22}$/.test(d.pass.channel) && /^[A-Za-z0-9_-]{43}$/.test(d.pass.key);
      chrome.runtime.sendMessage(ok ? { type: "set-pass", pass: { channel: d.pass.channel, key: d.pass.key } } : { type: "clear-pass" });
    }
    if (d.type === "annees:toggle") chrome.runtime.sendMessage({ type: "set-enabled", on: !!d.on }).then(announce);
    if (d.type === "annees:gw" && d.gw) chrome.runtime.sendMessage({ type: "set-gw", gw: d.gw });
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", announce); else announce();
})();
