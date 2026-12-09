// ANNÉES · Verbindung zur App und zu Supabase.
// Katalog: dieselbe öffentliche RPC wie die App (get_catalog_delta, Publishable Key, kein Login).
// Web-Pass: Ende-zu-Ende verschlüsselt (supabase/migrations/20261209210000_web_pass.sql im App-Repo).
//   Browser würfelt Kanal + Schlüssel → QR-Code https://années.de/w/#kanal.schlüssel → App rechnet lokal,
//   verschlüsselt mit AES-256-GCM → Server speichert nur Chiffretext → Browser entschlüsselt hier.

export const SUPABASE = "https://bfliaqgpabsclozccxff.supabase.co";
const KEY = "sb_publishable_XTlyqMC-01wOoJfnSMw9kw_Out0Eqwu";   // öffentlich, durch RLS geschützt (wie in der App)
const LS = "annees.pass";

export async function rpc(fn, params = {}) {
  const r = await fetch(`${SUPABASE}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(params),
  });
  if (!r.ok) throw new Error(`${fn}: ${r.status}`);
  return r.json();
}

// Katalog mit 6 h Cache im Browser (Cache API) – spart Datenvolumen bei jedem Besuch.
export async function loadCatalog() {
  const url = `${SUPABASE}/rest/v1/rpc/get_catalog_delta#web`;
  let cache = null;
  try { cache = await caches.open("annees-catalog"); } catch {}
  if (cache) {
    const hit = await cache.match(url);
    if (hit && Date.now() - Number(hit.headers.get("x-at") || 0) < 6 * 3600e3) return hit.json();
  }
  const data = await rpc("get_catalog_delta", {});
  if (cache) cache.put(url, new Response(JSON.stringify(data), { headers: { "x-at": String(Date.now()), "content-type": "application/json" } })).catch(() => {});
  return data;
}

const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));

export function newPairing() {
  const channel = b64u(crypto.getRandomValues(new Uint8Array(16)));
  const key = b64u(crypto.getRandomValues(new Uint8Array(32)));
  return { channel, key, url: `https://xn--annes-dsa.de/w/#${channel}.${key}` };
}

export async function open(box, key) {
  const raw = unb64u(box), k = await crypto.subtle.importKey("raw", unb64u(key), "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, k, raw.slice(12));
  return JSON.parse(new TextDecoder().decode(plain));
}

// Ergebnis der App → { at, fits: Map(modelId → {size, p, ok}) }
export function digest(payload) {
  const fits = new Map();
  for (const [id, size, p, ok] of payload.r || []) fits.set(id, { size, p, ok: ok === 1 });
  return { at: payload.at, fits };
}

export async function fetchPass(p) {
  const res = await rpc("web_pass_get", { p_channel: p.channel });
  if (!res || !res.box) return null;
  return digest(await open(res.box, p.key));
}

export const stored = () => { try { return JSON.parse(localStorage.getItem(LS)); } catch { return null; } };
export const store = p => localStorage.setItem(LS, JSON.stringify({ channel: p.channel, key: p.key }));
export async function forget() {
  const p = stored();
  localStorage.removeItem(LS);
  window.postMessage({ type: "annees:pass", pass: null }, location.origin);   // Browser-Erweiterung ebenfalls abmelden
  if (p) try { await rpc("web_pass_delete", { p_channel: p.channel }); } catch {}
}
