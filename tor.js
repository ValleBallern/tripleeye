// TripleEye. SPDX-License-Identifier: AGPL-3.0-only
// Das Tor zur verschluesselten Fassung: Aus dem Code wird der Schluessel. Er bleibt auf diesem Geraet, nichts wird verschickt.
const $ = q => document.querySelector(q), sagt = t => { $('#sagt').textContent = t; };
const lager = () => new Promise((ok, f) => { const a = indexedDB.open('tripleeye-tor', 1); a.onupgradeneeded = () => a.result.createObjectStore('s'); a.onsuccess = () => ok(a.result); a.onerror = () => f(a.error); });
const tu = async (art, g) => { const d = await lager(); return new Promise((ok, f) => { const t = d.transaction('s', art), a = g(t.objectStore('s')); t.oncomplete = () => { d.close(); ok(a.result); }; t.onerror = t.onabort = () => { d.close(); f(t.error); }; }); };

async function schluessel(code) {
  const { salz, runden } = await fetch('tor.json', { cache: 'no-store' }).then(r => r.json());
  const roh = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  // Als einfache Bytes: Einen fertigen CryptoKey kann das Hintergrund-Programm auf manchen iPads nicht aus dem Speicher lesen
  const bytes = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(atob(salz), c => c.charCodeAt(0)), iterations: runden }, roh, 256);
  const k = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt']);
  const l = await fetch('d/liste', { cache: 'no-store' }).then(r => r.arrayBuffer());
  await crypto.subtle.decrypt({ name: 'AES-GCM', iv: l.slice(0, 12) }, k, l.slice(12)); // falscher Code: wirft
  return bytes;
}
const warte = ms => new Promise(ok => setTimeout(ok, ms));
// Gibt dem Hintergrund-Programm den Schluessel und wartet auf seine Antwort: null = kennt die Frage nicht (alte Fassung)
const frag = (w, bytes) => new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data); setTimeout(() => ok(null), 9000); w.postMessage({ tu: 'schluessel', bytes }, [c.port2]); });
async function auf(bytes) {
  const r = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  await r.update().catch(() => {}); // sonst antwortet noch die alte Fassung
  for (let i = 0; i < 60 && (r.installing || r.waiting || !r.active); i++) await warte(150);
  const a = await frag(r.active ?? (await navigator.serviceWorker.ready).active, bytes);
  if (a?.fehler) throw Error(a.fehler);
  // Laeuft es im Kreis (viermal in 25 Sekunden), sagen warum, statt endlos neu zu laden
  const wann = JSON.parse(sessionStorage.getItem('torwann') ?? '[]').filter(x => x > Date.now() - 25000);
  if (wann.length >= 4) { sessionStorage.removeItem('torwann'); throw Error(`Die App geht nicht auf (${a ? a.grund || 'kein Grund bekannt' : 'keine Antwort'}). Schick bitte ein Foto davon.`); }
  sessionStorage.setItem('torwann', JSON.stringify([...wann, Date.now()]));
  // Eine neue Adresse statt neu laden: Safari nimmt sonst manchmal diesen Eingang wieder aus dem Zwischenspeicher.
  // Kommt etwas dazwischen, zum Beispiel ein Tipp auf einen Link, noch einmal
  for (let i = 0; i < 5; i++) { location.replace(`./?auf=${Date.now()}${location.hash}`); await warte(3000); }
  throw Error('Die App geht nicht auf. Schließ die Seite und öffne sie neu.');
}
const merke = async b => { await tu('readwrite', s => s.put(b, 'k2')); try { await (await caches.open('tripleeye-tor')).put('schluessel', new Response(b.slice(0))); } catch { /* der andere Speicher genuegt */ } };
const geht = 'serviceWorker' in navigator && crypto.subtle && 'indexedDB' in window;
if (!geht) { sagt('Dieser Browser kann die App nicht öffnen. Nimm Safari oder Chrome, nicht im privaten Fenster.'); $('button').disabled = true; }
else { const da = await tu('readonly', s => s.get('k2')).catch(() => null); if (da) { sagt('Wird geöffnet …'); auf(da).catch(e => sagt(`Das hat nicht geklappt: ${e.message}`)); } }
$('#tor').addEventListener('submit', async e => {
  e.preventDefault();
  const code = $('#code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!code || !geht) return;
  $('button').disabled = true; sagt('Einen Moment …');
  try {
    const k = await schluessel(code).catch(f => { throw f.name === 'OperationError' ? Error('Der Code stimmt nicht.') : Error('Keine Verbindung. Versuch es gleich noch einmal.'); });
    await merke(k); sessionStorage.removeItem('torwann'); await auf(k);
  } catch (f) { sagt(f.message); $('button').disabled = false; }
});
