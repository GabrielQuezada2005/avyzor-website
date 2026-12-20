# Werkbank – Adrians App (lokal, ohne Cloud, ohne Kosten)
Start (Mac): `node server.js` → http://127.0.0.1:4870 (Safari). Aufs iPhone: `HOST=0.0.0.0 node server.js`, dann http://<Mac-IP>:4870 öffnen, Zugangscode aus `daten/token.txt` in Einstellungen, „Zum Home-Bildschirm“.
- Tabs: Heute · Anfragen (Status, Anrufen/WhatsApp/Mail) · Termine (+ .ics für Kalender) · Angebote (Positionen, § 19, Drucken/PDF) · Fotos (nur auf dem Gerät)
- Mikro-Knopf: „Termin morgen um 10 Uhr Montage bei Schmidt in Giebelstadt“, „Notiz …“, „Rückruf von Müller 0171…“ – lokal erkannt, Vorschau, dann Anlegen.
- Website-Anbindung: kontakt.html hat `<meta name="werkbank-url" content="">`. Dort die öffentliche Server-Adresse eintragen (erst beim Livegang, braucht https-Adresse, z. B. Tunnel). Das Formular schickt dann zusätzlich an `/api/anfrage`; die App holt es alle 30 s.
- Daten: daten/daten.json (Sicherung = Datei kopieren). Nichts online, kein Deploy.
