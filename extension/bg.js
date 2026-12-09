// ANNÉES-Erweiterung · Hintergrund: Katalog-Index und Web-Pass (verschlüsselt, siehe années.de/#sicherheit).
// Alles Abgleichen passiert lokal. An uns geht nur, was années.de auch lädt: öffentlicher Katalog + Chiffretext.

const SUPABASE = "https://bfliaqgpabsclozccxff.supabase.co";
const KEY = "sb_publishable_XTlyqMC-01wOoJfnSMw9kw_Out0Eqwu";
const INDEX_TTL = 12 * 3600e3, FITS_TTL = 10 * 60e3;

async function rpc(fn, params = {}) {
  const r = await fetch(`${SUPABASE}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(params),
  });
  if (!r.ok) throw new Error(fn + " " + r.status);
  return r.json();
}

export const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// Schlüssel aus einer Bild-URL: Humanic-Artikelnummer, shop4runners-Artikel (style-farbe) und Style allein.
export function keysOf(url) {
  const out = [];
  const h = /imagedelivery\/[^/]+\/(\d{8,12})_\d+/.exec(url);
  if (h) out.push("h:" + h[1]);
  const s = /\/media\/catalog\/product\/.*?-(\d{5,8})-(\d{1,3})(?:_\d+)+\.(?:jpe?g|png|webp)/i.exec(url);
  if (s) out.push(`s:${s[1]}-${s[2]}`, `st:${s[1]}`);
  const f = /\/media\/catalog\/product\/(?:cache\/[^/]+\/)?(?:[^/]\/[^/]\/)?([^/]+?)(?:_\d+)+\.(?:jpe?g|png|webp)/i.exec(url);
  if (f) out.push("f:" + f[1].toLowerCase());
  return out;
}

async function buildIndex() {
  const c = await rpc("get_catalog_delta", {});
  const brands = Object.fromEntries(c.brands.map(b => [b.id, b.name]));
  const merchants = Object.fromEntries(c.merchants.map(m => [m.id, m.name]));
  const offers = {};
  for (const o of c.offers) if (o.is_active && (!offers[o.model_id] || o.price_cents < offers[o.model_id].price_cents)) offers[o.model_id] = o;
  const keys = {}, names = {}, models = {};
  for (const m of c.models) {
    if (!m.is_active || !m.is_public) continue;
    const o = offers[m.id];
    models[m.id] = { id: m.id, brand: brands[m.brand_id] || "", name: m.name, price: o?.price_cents ?? null, shop: o ? merchants[o.merchant_id] : null };
    for (const u of [m.image_url, ...(m.image_urls || [])]) for (const k of keysOf(u || "")) {
      if (k.startsWith("st:")) (keys[k] ||= m.id);          // Style: erster Treffer reicht (gleiche Leiste, andere Farbe)
      else keys[k] = m.id;
    }
    names[norm(`${brands[m.brand_id] || ""} ${m.name}`)] ||= m.id;
  }
  const index = { at: Date.now(), keys, names, models };
  await chrome.storage.local.set({ index });
  return index;
}
async function index() {
  const { index } = await chrome.storage.local.get("index");
  if (index && Date.now() - index.at < INDEX_TTL) return index;
  try { return await buildIndex(); } catch { return index || null; }
}

const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function fits() {
  const { pass, fits } = await chrome.storage.local.get(["pass", "fits"]);
  if (!pass) return null;
  if (fits && fits.channel === pass.channel && Date.now() - fits.at < FITS_TTL) return fits.map;
  try {
    const res = await rpc("web_pass_get", { p_channel: pass.channel });
    if (!res || !res.box) { await chrome.storage.local.remove(["pass", "fits"]); return null; }
    const raw = unb64u(res.box), k = await crypto.subtle.importKey("raw", unb64u(pass.key), "AES-GCM", false, ["decrypt"]);
    const plain = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, k, raw.slice(12))));
    const map = {};
    for (const [id, size, p, ok] of plain.r || []) map[id] = { size, p, ok: ok === 1 };
    await chrome.storage.local.set({ fits: { channel: pass.channel, at: Date.now(), map } });
    return map;
  } catch { return fits?.map || null; }
}

function resolve(ix, keys, name) {
  for (const pref of ["h:", "s:", "f:", "st:"]) for (const k of keys) if (k.startsWith(pref) && ix.keys[k]) return ix.keys[k];
  return name ? ix.names[norm(name)] || null : null;
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  (async () => {
    // Von années.de (bridge.js): Verbindung, Schalter, Gegenwert.
    if (msg.type === "set-pass") { await chrome.storage.local.set({ pass: msg.pass }); await chrome.storage.local.remove("fits"); return reply({}); }
    if (msg.type === "clear-pass") { await chrome.storage.local.remove(["pass", "fits"]); return reply({}); }
    if (msg.type === "set-enabled") { await chrome.storage.local.set({ enabled: !!msg.on }); return reply({}); }
    if (msg.type === "set-gw") { await chrome.storage.local.set({ gw: msg.gw }); return reply({}); }
    const { enabled = true, gw = null, pass = null } = await chrome.storage.local.get(["enabled", "gw", "pass"]);
    if (msg.type === "state") return reply({ enabled, connected: !!pass, gw });
    if (!enabled) return reply({ enabled: false });
    const ix = await index();
    if (!ix) return reply({ enabled, error: "offline" });
    const f = await fits();
    if (msg.type === "lookup") {
      const id = resolve(ix, msg.keys, msg.name);
      return reply({ enabled, connected: !!f, gw, model: id ? ix.models[id] : null, fit: id && f ? f[id] || null : null });
    }
    if (msg.type === "badges") {
      if (!f) return reply({ enabled, badges: {} });
      const badges = {};
      for (const [ref, keys] of Object.entries(msg.items)) { const id = resolve(ix, keys); if (id && f[id]) badges[ref] = f[id]; }
      return reply({ enabled, badges });
    }
    reply({});
  })();
  return true;
});
