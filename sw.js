// TripleEye. SPDX-License-Identifier: AGPL-3.0-only
// Verschluesselte Fassung: Im Netz liegen nur unlesbare Dateien. Mit dem Schluessel aus dem Tor (nur auf diesem Geraet) macht
// dieses Programm daraus wieder die App. Es haelt sie auch vorraetig, damit sie ohne Netz aufgeht. Gespeicherte Spiele liegen woanders.
const LAGER = 'tripleeye-zu-1', HIER = new URL('./', self.location).href;
const TYP = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json', json: 'application/json', wasm: 'application/wasm', zip: 'application/zip', mp3: 'audio/mpeg', txt: 'text/plain; charset=utf-8' };
let key = null, liste = null, grund = '';
// Safari zeigt ohne Netz manchmal noch den Eingang aus seinem Zwischenspeicher. Damit der dann weiterleitet, liegt sein Programm auch im Vorrat
const EINGANG = ['tor.js', 'tor.json'];
const roh = new WeakMap(); // zu jeder gelesenen Liste genau die Bytes, aus denen sie kommt. Abgelegt wird nur dieses Paar
const laufend = new Map();

// k2: der Schluessel als Bytes. k: frueher als CryptoKey, den liest Safari hier nicht ueberall
const ausSpeicher = () => new Promise(ok => { const a = indexedDB.open('tripleeye-tor', 1); a.onupgradeneeded = () => a.result.createObjectStore('s'); a.onerror = () => ok(null); a.onsuccess = () => { const d = a.result; try { const s = d.transaction('s').objectStore('s'), neu = s.get('k2'), alt = s.get('k'); alt.onsuccess = () => { ok(neu.result ?? alt.result ?? null); d.close(); }; alt.onerror = () => { ok(neu.result ?? null); d.close(); }; } catch { ok(null); d.close(); } }; });
const nimm = async b => (b instanceof ArrayBuffer ? crypto.subtle.importKey('raw', b, 'AES-GCM', false, ['decrypt']) : b);
async function ausTor() {
  const a = await ausSpeicher().catch(() => null); if (a) return nimm(a);
  const c = await caches.open('tripleeye-tor').then(l => l.match(`${HIER}schluessel`)).catch(() => null); return c ? nimm(await c.arrayBuffer()) : null;
}
const auf = async b => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12));
const lies = async r => JSON.parse(new TextDecoder().decode(await auf(await r.arrayBuffer())));

// Immer zuerst die neueste Liste, nach vier Sekunden ohne Antwort die gespeicherte
async function neueste() {
  const u = `${HIER}d/liste`, lager = await caches.open(LAGER), alt = await lager.match(u);
  const netz = fetch(u, { cache: 'no-store' }).then(async r => { if (!r.ok) throw Error('Liste fehlt'); const c = r.clone(), l = await lies(r); if (!alt) await lager.put(u, c.clone()); roh.set(l, c); return l; }); // sonst gilt sie ohne Netz erst, wenn alles da ist: hole()
  if (!alt) return (liste = await netz);
  let uhr; const spaet = new Promise((_, f) => { uhr = setTimeout(() => f(Error('zu langsam')), 4000); });
  try { liste = await Promise.race([netz, spaet]); } catch { netz.catch(() => {}); liste = await lies(alt); } finally { clearTimeout(uhr); }
  return liste;
}
// Der Name einer Datei haengt an ihrem Inhalt: Was im Lager liegt, ist nie veraltet
// o-...: freie Fremdprogramme (Pyodide, ONNX Runtime) liegen offen da, weil Safari sie an diesem Programm vorbei laedt
// Fragen mehrere zugleich nach derselben Datei, wird sie nur einmal geholt. Gibt den ganzen Inhalt zurueck
function stueck(weg, name) { return laufend.get(name) ?? (() => { const p = inhalt(weg, name).finally(() => laufend.delete(name)); laufend.set(name, p); return p; })(); }
async function inhalt(weg, name) {
  const u = `${HIER}d/${name}`, lager = await caches.open(LAGER), da = await lager.match(u);
  if (da) return da.arrayBuffer();
  const r = await fetch(name.startsWith('o-') ? HIER + weg : u); if (!r.ok) throw Error(`${name} fehlt`);
  const b = await r.arrayBuffer();
  await lager.put(u, new Response(b)).catch(() => {}); // voller Speicher: dann eben ohne Vorrat
  return b;
}
async function antwort(q) {
  key ??= await ausTor();
  if (!key) { if (q.mode === 'navigate') throw Error('Kein Schluessel'); return fetch(q); }
  const seite = q.mode === 'navigate';
  if (seite || !liste) await neueste();
  const weg = seite ? 'index.html' : decodeURIComponent(q.url.split(/[?#]/)[0].slice(HIER.length)), name = liste.dateien[weg];
  if (!name) return fetch(q).catch(async () => (await (await caches.open(LAGER)).match(HIER + weg)) ?? new Response('', { status: 404 }));
  const k = { 'content-type': TYP[weg.split('.').pop()] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': /\.(webp|png|svg|woff2)$/.test(weg) ? 'max-age=600' : 'no-store' };
  const b = await stueck(weg, name);
  return new Response(name.startsWith('o-') ? b : await auf(b), { headers: k });
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const q = e.request;
  if (q.method !== 'GET' || !q.url.startsWith(HIER) || q.url.startsWith(`${HIER}d/`)) return;
  e.respondWith(antwort(q).catch(async f => {
    if (q.mode !== 'navigate') throw f;
    grund = String(f?.message ?? f);
    return fetch(q).catch(() => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>TripleEye</title><body style="background:#0B0B0E;color:#F4F2EE;font:18px sans-serif;padding:40px"><h1>Keine Verbindung</h1><p>Geh einmal ins Internet und lade neu. Deine Spiele sind noch da.</p><p id="grund" style="color:#888">${String(f).slice(0, 200).replaceAll('<', '&lt;')}</p>`, { status: 503, headers: { 'content-type': TYP.html } }));
  }));
});
// Das Tor gibt den Schluessel direkt her und erfaehrt, ob er passt und woran es zuletzt lag
self.addEventListener('message', e => { if (e.data?.tu === 'schluessel') e.waitUntil((async () => { try { key = await nimm(e.data.bytes); await neueste(); e.ports[0].postMessage({ ok: true, grund }); } catch (f) { key = null; e.ports[0].postMessage({ fehler: String(f?.message || f?.name || f) }); } })()); });
self.addEventListener('message', e => { if (e.data?.tu === 'gleiche') e.waitUntil(gleiche(!!e.data.alles).then(erg => e.source?.postMessage({ offline: erg }), f => e.source?.postMessage({ offline: { fehler: String(f.message ?? f) } }))); });

function gleiche(alles) { return laufend.get(alles) ?? (() => { const p = hole(alles).finally(() => laufend.delete(alles)); laufend.set(alles, p); return p; })(); }
async function hole(alles) {
  key ??= await ausTor(); if (!key) throw Error('Erst den Code eingeben');
  const l = await neueste(), grund = Object.entries(l.dateien).filter(([w]) => alles || !w.startsWith('rechner/'));
  for (let i = 0; i < grund.length; i += 6) await Promise.all(grund.slice(i, i + 6).map(([w, n]) => stueck(w, n)));
  const lager = await caches.open(LAGER); if (roh.has(l)) await lager.put(`${HIER}d/liste`, roh.get(l).clone());
  await Promise.all(EINGANG.map(n => fetch(HIER + n, { cache: 'no-store' }).then(r => r.ok && lager.put(HIER + n, r)).catch(() => {})));
  const gibt = new Set([...Object.values(l.dateien).map(n => `${HIER}d/${n}`), ...EINGANG.map(n => HIER + n)]);
  for (const q of await lager.keys()) if (q.url !== `${HIER}d/liste` && !gibt.has(q.url)) await lager.delete(q); // alte Fassungen
  const rechner = Object.entries(l.dateien).filter(([w]) => w.startsWith('rechner/'));
  return { dateien: grund.length, erkennung: (await Promise.all(rechner.map(([, n]) => lager.match(`${HIER}d/${n}`)))).every(Boolean) };
}
