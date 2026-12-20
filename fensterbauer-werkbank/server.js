// Adrian-App: kleiner Server ohne Abhängigkeiten. Start: node server.js  (Port 4870)
// Nimmt Website-Anfragen an (POST /api/anfrage) und synchronisiert die App-Daten (GET/PUT /api/daten).
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = +process.env.PORT || 4870, HOST = process.env.HOST || '127.0.0.1';
const DIR = process.env.DATA_DIR || path.join(__dirname, 'daten'), PUB = path.join(__dirname, 'public');
fs.mkdirSync(DIR, { recursive: true });
const F = n => path.join(DIR, n);
const lies = (n, d) => { try { return JSON.parse(fs.readFileSync(F(n), 'utf8')); } catch { return d; } };
const schreibe = (n, v) => { fs.writeFileSync(F(n) + '.tmp', JSON.stringify(v)); fs.renameSync(F(n) + '.tmp', F(n)); };
if (!fs.existsSync(F('token.txt'))) fs.writeFileSync(F('token.txt'), crypto.randomBytes(9).toString('hex'));
const TOKEN = fs.readFileSync(F('token.txt'), 'utf8').trim();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
// Mail an Adrian (optional): SMTP über SSL (Port 465) mit SEINEM Postfach. Zugangsdaten nur als Umgebungsvariablen, nie im Code:
// SMTP_HOST SMTP_USER SMTP_PASS [SMTP_PORT=465] [MAIL_TO=SMTP_USER]
const tls = require('tls');
function mail(betreff, text, an) {
  const H = process.env.SMTP_HOST, U = process.env.SMTP_USER, P = process.env.SMTP_PASS, TO = an || process.env.MAIL_TO || U;
  if (!H || !U || !P || !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(TO)) return Promise.resolve(false);
  return new Promise(ok => {
    const so = tls.connect({ host: H, port: +process.env.SMTP_PORT || 465, servername: H }); so.setTimeout(15000, () => { so.destroy(); ok(false); }); so.on('error', () => ok(false));
    const b64 = x => Buffer.from(x).toString('base64'), clean = x => String(x).replace(/[\r\n]+/g, ' ');
    const msg = ['From: Werkbank <' + U + '>', 'To: ' + TO, 'Subject: =?UTF-8?B?' + b64(clean(betreff)) + '?=', 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64(text).replace(/(.{76})/g, '$1\r\n')].join('\r\n');
    const schritte = [null, 'EHLO werkbank', 'AUTH LOGIN', b64(U), b64(P), 'MAIL FROM:<' + U + '>', 'RCPT TO:<' + TO + '>', 'DATA', msg + '\r\n.', 'QUIT']; let i = 0, puf = '';
    so.on('data', d => { puf += d; if (!/(^|\n)\d{3} [^\n]*\n$/.test(puf)) return; const code = +puf.slice(0, 3); puf = ''; if (code >= 400) { so.destroy(); return ok(false); } if (++i < schritte.length) so.write(schritte[i] + '\r\n'); else { so.end(); ok(true); } });
  });
}

// ---- Erinnerungen: Termin (24 h vorher) und Zahlung (nach Fälligkeit). Nur an Adressen, die der Kunde selbst angegeben hat.
// Ohne SMTP-Zugang entstehen nur ENTWÜRFE (daten/entwuerfe.json), die Adrian in der App sieht und selbst abschickt.
const SMTP_AN = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
const dt = (d) => new Date(d).toLocaleDateString('de-DE', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
const eur = n => (+n || 0).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
async function erinnerungen() {
  const D = lies('daten.json', {}); const F = D.firma || {}; if (F.auto === false) return;
  const gesendet = lies('erinnert.json', {}), entw = lies('entwuerfe.json', []); let geaendert = false;
  const sig = '\n\nMit freundlichen Grüßen\nAdrian Velicu' + (F.tel ? '\nTel. ' + F.tel : '') + (F.adresse ? '\n' + F.adresse : '');
  const jetzt = Date.now();
  const los = async (key, an, betreff, text) => {
    if (gesendet[key] || !an) return; geaendert = true;
    if (SMTP_AN() && await mail(betreff, text, an)) gesendet[key] = { art: 'gesendet', zeit: new Date().toISOString() };
    else if (!SMTP_AN()) { gesendet[key] = { art: 'entwurf', zeit: new Date().toISOString() }; entw.push({ id: key, an, betreff, text, zeit: new Date().toISOString() }); }
  };
  for (const t of D.termine || []) {
    const a = (D.anfragen || []).find(x => x.id === t.anfrage); if (!a || !a.email || !t.tag) continue;
    const start = new Date(t.tag + 'T' + (/^\d\d:\d\d$/.test(t.zeit) ? t.zeit : '09:00') + ':00').getTime();
    if (start > jetzt && start - jetzt <= 24 * 36e5) await los('t-' + t.id, a.email, 'Erinnerung an Ihren Termin – ' + (F.name || 'Adrian Velicu'),
      'Guten Tag ' + (a.name || '') + ',\n\nzur Erinnerung: Wir haben einen Termin (' + (t.art || 'Termin') + ') am ' + dt(t.tag) + ' um ' + t.zeit + ' Uhr' + (t.ort ? ' in ' + t.ort : '') + '.\nFalls Sie den Termin nicht wahrnehmen können, rufen Sie mich bitte kurz an.' + sig);
  }
  for (const r of D.rechnungen || []) {
    if (r.status === 'bezahlt' || !r.email || !r.faellig) continue;
    if (new Date(r.faellig).getTime() + 864e5 <= jetzt) await los('r-' + r.id, r.email, 'Zahlungserinnerung zu Rechnung ' + r.nr,
      'Guten Tag ' + (r.kunde || '') + ',\n\nzu unserer Rechnung ' + r.nr + ' über ' + eur((r.pos || []).reduce((s, p) => s + (+p.menge || 0) * (+p.preis || 0), 0)) + ' war der ' + dt(r.faellig) + ' als Zahlungsziel genannt. Ich konnte noch keinen Zahlungseingang feststellen.\nFalls Sie bereits bezahlt haben, sehen Sie diese Nachricht bitte als gegenstandslos an. Ansonsten überweisen Sie den Betrag bitte auf das Konto' + (F.iban ? ' ' + F.iban : ' laut Rechnung') + ' (Verwendungszweck ' + r.nr + ').' + sig);
  }
  if (geaendert) { schreibe('erinnert.json', gesendet); schreibe('entwuerfe.json', entw); }
}
setInterval(() => erinnerungen().catch(() => {}), 10 * 60 * 1000); setTimeout(() => erinnerungen().catch(() => {}), 5000);
const treffer = {}; // sehr einfache Bremse pro IP
const lokal = r => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(r.socket.remoteAddress);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type,x-token', 'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS' };
const antwort = (res, code, obj, extra) => { res.writeHead(code, Object.assign({ 'content-type': 'application/json' }, cors, extra)); res.end(JSON.stringify(obj)); };
const body = (req, max = 2e6) => new Promise((ok, no) => { let b = '', n = 0; req.on('data', c => { n += c.length; if (n > max) { no(new Error('zu gross')); req.destroy(); } else b += c; }); req.on('end', () => ok(b)); });
const kurz = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  try {
    if (req.method === 'OPTIONS') return antwort(res, 204, {});
    if (u.pathname === '/api/anfrage' && req.method === 'POST') {
      const ip = req.socket.remoteAddress, t = Date.now(); treffer[ip] = (treffer[ip] || []).filter(x => t - x < 6e4); if (treffer[ip].length >= 10) return antwort(res, 429, { fehler: 'zu viele' }); treffer[ip].push(t);
      let d = {}; try { d = JSON.parse(await body(req, 5e4)); } catch { return antwort(res, 400, { fehler: 'ungueltig' }); }
      if (d['bot-feld']) return antwort(res, 200, { ok: true }); // Spam still verwerfen
      const tw = d.formular === 'termin';
      const a = { id: 'w' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'), quelle: 'website', eingang: new Date().toISOString(), status: tw ? 'Terminwunsch' : 'neu',
        wunsch: tw ? { art: kurz(d.art, 40), tag: kurz(d.wunsch_tag, 10), zeit: kurz(d.wunsch_zeit, 30) } : undefined,
        name: kurz(d.name, 120), telefon: kurz(d.telefon, 60), email: kurz(d.email, 160), ort: kurz(d.objekt_ort, 120), gebaeude: kurz(d.gebaeude, 60), zeitraum: kurz(d.zeitraum, 80),
        leistungen: [].concat(d.leistung || []).map(x => kurz(x, 60)).slice(0, 10), planer: kurz(d.konfigurator, 1500), nachricht: kurz(d.nachricht, 3000) };
      if (!a.name && !a.telefon) return antwort(res, 400, { fehler: 'leer' });
      const l = lies('eingang.json', []); l.push(a); schreibe('eingang.json', l);
      mail((tw ? 'Terminwunsch: ' : 'Neue Anfrage: ') + a.name, ['Name: ' + a.name, 'Telefon: ' + a.telefon, 'E-Mail: ' + a.email, 'Ort: ' + a.ort, tw ? 'Wunschtermin: ' + a.wunsch.art + ', ' + a.wunsch.tag + ' ' + a.wunsch.zeit : 'Leistungen: ' + a.leistungen.join(', '), 'Zeitraum: ' + a.zeitraum, '', a.nachricht, a.planer ? '\nWunsch-Planer: ' + a.planer : '', '\n(Auch in der Werkbank-App.)'].join('\n')).catch(() => {});
      return antwort(res, 200, { ok: true });
    }
    if (u.pathname.startsWith('/api/')) {
      if ((req.headers['x-token'] || u.searchParams.get('t')) !== TOKEN) return antwort(res, 401, { fehler: 'Zugangscode fehlt' });
      if (u.pathname === '/api/eingang' && req.method === 'GET') return antwort(res, 200, lies('eingang.json', []));
      if (u.pathname === '/api/eingang' && req.method === 'POST') { // App meldet abgeholte Ids -> aus Eingang entfernen
        const ids = JSON.parse(await body(req, 1e5)).ids || []; schreibe('eingang.json', lies('eingang.json', []).filter(a => !ids.includes(a.id))); return antwort(res, 200, { ok: true });
      }
      if (u.pathname === '/api/entwuerfe' && req.method === 'GET') return antwort(res, 200, lies('entwuerfe.json', []));
      if (u.pathname === '/api/entwuerfe' && req.method === 'POST') { const ids = JSON.parse(await body(req, 1e5)).erledigt || []; schreibe('entwuerfe.json', lies('entwuerfe.json', []).filter(e => !ids.includes(e.id))); return antwort(res, 200, { ok: true }); }
      if (u.pathname === '/api/daten' && req.method === 'GET') return antwort(res, 200, lies('daten.json', {}));
      if (u.pathname === '/api/daten' && req.method === 'PUT') { const d = JSON.parse(await body(req, 8e6)); schreibe('daten.json', d); return antwort(res, 200, { ok: true }); }
      return antwort(res, 404, { fehler: 'unbekannt' });
    }
    let p = u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname);
    const f = path.normalize(path.join(PUB, p)); if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, buf) => {
      if (e) { res.writeHead(404); return res.end('nicht gefunden'); }
      if (p === '/index.html' && lokal(req)) buf = Buffer.from(buf.toString().replace('<!--TOKEN-->', '<script>window.APP_TOKEN="' + TOKEN + '"</script>'));
      res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' }); res.end(buf);
    });
  } catch (e) { antwort(res, 500, { fehler: 'Fehler' }); }
}).listen(PORT, HOST, () => console.log('Adrian-App: http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT + '  (Zugangscode für andere Geräte: daten/token.txt)'));
