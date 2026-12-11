// Erzeugt data/nachrichten.enc.json aus privaten Klartext-Dateien.
// Die Klartext-Dateien und das Passwort gehören NICHT ins Repository.
//
// Aufruf:
//   node tools/nachrichten-verschluesseln.mjs --robbi PFAD/robbi.txt --mausi PFAD/mausi-nachrichten.json \
//        --name NAME --kind KINDNAME --pass-datei PFAD/passwort.txt --out data/nachrichten.enc.json
// Gibt es die Passwort-Datei noch nicht, wird ein Passwort erzeugt und dort gespeichert.
// robbi.txt: Abschnitte [Zufällig], [Besondere Tage], [Meilensteine] wie in tools/robbi-vorlage.txt.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { webcrypto as wc, randomBytes } from 'node:crypto';

const a = Object.fromEntries(process.argv.slice(2).reduce((acc, x, i, arr) => (x.startsWith('--') ? acc.concat([[x.slice(2), arr[i + 1]]]) : acc), []));
if (!a['pass-datei'] || !a.out) { console.error('Fehlt: --pass-datei und --out'); process.exit(1); }
let pass;
if (existsSync(a['pass-datei'])) pass = readFileSync(a['pass-datei'], 'utf8').trim();
else {
  const W = ['wolke', 'tee', 'sonne', 'kissen', 'stern', 'apfel', 'feder', 'mond', 'blume', 'regen', 'herz', 'welle', 'birke', 'honig', 'lampe', 'socke'];
  pass = Array.from(randomBytes(5)).map((b) => W[b % W.length]).join('-') + '-' + (randomBytes(2).readUInt16BE() % 90 + 10);
  writeFileSync(a['pass-datei'], pass + '\n'); console.log('Neues Passwort erzeugt und gespeichert:', pass);
}
const payload = {
  robbi: a.robbi ? readFileSync(a.robbi, 'utf8') : '',
  mausi: a.mausi ? JSON.parse(readFileSync(a.mausi, 'utf8')) : null,
  name: a.name || '', kind: a.kind || ''
};
// Salz bleibt gleich, solange es die Ausgabedatei gibt: dann funktioniert der Schlüssel auf dem Handy weiter.
let salt = randomBytes(16), iter = 310000;
if (existsSync(a.out)) { try { const old = JSON.parse(readFileSync(a.out, 'utf8')); salt = Buffer.from(old.salt, 'base64'); iter = old.iter; } catch (e) {} }
const iv = randomBytes(12);
const base = await wc.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
const bits = await wc.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, 256);
const key = await wc.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt']);
const ct = await wc.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
const b64 = (u) => Buffer.from(u).toString('base64');
writeFileSync(a.out, JSON.stringify({ v: 1, iter, salt: b64(salt), iv: b64(iv), data: b64(new Uint8Array(ct)) }));
const m = payload.mausi && payload.mausi.nachrichten ? payload.mausi.nachrichten.length : 0;
console.log(`Geschrieben: ${a.out} (Robbi-Text ${payload.robbi.length} Zeichen, Mausi ${m} Einträge)`);
