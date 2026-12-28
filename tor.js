// TripleEye. SPDX-License-Identifier: AGPL-3.0-only
// Das Tor zur verschluesselten Fassung: Aus dem Code wird der Schluessel. Er bleibt auf diesem Geraet, nichts wird verschickt.
const $ = q => document.querySelector(q), sagt = t => { $('#sagt').textContent = t; };
const lager = () => new Promise((ok, f) => { const a = indexedDB.open('tripleeye-tor', 1); a.onupgradeneeded = () => a.result.createObjectStore('s'); a.onsuccess = () => ok(a.result); a.onerror = () => f(a.error); });
const tu = async (art, g) => { const d = await lager(); return new Promise((ok, f) => { const t = d.transaction('s', art), a = g(t.objectStore('s')); t.oncomplete = () => { d.close(); ok(a.result); }; t.onerror = t.onabort = () => { d.close(); f(t.error); }; }); };

async function schluessel(code) {
  const { salz, runden } = await fetch('tor.json', { cache: 'no-store' }).then(r => r.json());
  const roh = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
  const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(atob(salz), c => c.charCodeAt(0)), iterations: runden }, roh, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const l = await fetch('d/liste', { cache: 'no-store' }).then(r => r.arrayBuffer());
  await crypto.subtle.decrypt({ name: 'AES-GCM', iv: l.slice(0, 12) }, k, l.slice(12)); // falscher Code: wirft
  return k;
}
async function auf() {
  await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  await navigator.serviceWorker.ready;
  // Merken, damit es nicht im Kreis laeuft, wenn der Browser die App nicht uebernimmt
  if (+sessionStorage.getItem('tor') > Date.now() - 6000) return sagt('Lade die Seite bitte einmal neu.');
  sessionStorage.setItem('tor', Date.now()); location.reload();
}
const geht = 'serviceWorker' in navigator && crypto.subtle && 'indexedDB' in window;
if (!geht) { sagt('Dieser Browser kann die App nicht öffnen. Nimm Safari oder Chrome, nicht im privaten Fenster.'); $('button').disabled = true; }
else if (await tu('readonly', s => s.get('k')).catch(() => null)) { sagt('Wird geöffnet …'); auf().catch(e => sagt(`Das hat nicht geklappt: ${e.message}`)); }
$('#tor').addEventListener('submit', async e => {
  e.preventDefault();
  const code = $('#code').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!code || !geht) return;
  $('button').disabled = true; sagt('Einen Moment …');
  try {
    const k = await schluessel(code).catch(f => { throw f.name === 'OperationError' ? Error('Der Code stimmt nicht.') : Error('Keine Verbindung. Versuch es gleich noch einmal.'); });
    await tu('readwrite', s => s.put(k, 'k')); await auf();
  } catch (f) { sagt(f.message); $('button').disabled = false; }
});
