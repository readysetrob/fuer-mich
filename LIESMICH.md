# Für mich – Web-App

Reine Web-App ohne Server. Alle Einträge liegen nur auf dem Handy (IndexedDB), offline per Service Worker.

## Was öffentlich ist (GitHub Pages)
Nur der App-Code, die Schriften, Icons und die Impulsfragen. Darin stehen keine Einträge und keine Botschaften.
Der Name der Tochter steht als Platzhalter {kind} in den Fragen; den echten Namen trägt man nur auf dem Handy ein.

## Nachrichten von Robbi und Mausi (verschlüsselt)
Liegen als `data/nachrichten.enc.json` im Repository, verschlüsselt (AES-GCM, Schlüssel per PBKDF2 aus einem Passwort).
Klartext und Passwort liegen nur privat (z. B. /mnt/project-files/botschaften-privat/), nie im Repository.

Erzeugen bzw. aktualisieren:
```
node tools/nachrichten-verschluesseln.mjs --robbi robbi.txt --mausi mausi-nachrichten.json \
     --name NAME --kind KINDNAME --pass-datei passwort.txt --out data/nachrichten.enc.json
```
Gibt es `passwort.txt` noch nicht, erzeugt das Skript ein Passwort. Das Salz bleibt gleich, solange die Ausgabedatei existiert;
so übernimmt das Handy neue Texte bei jedem App-Update automatisch.

Einmalig auf Ninis Handy: App-Adresse mit `#einrichten` am Ende öffnen, Passwort eingeben. Danach ist die Seite nicht mehr erreichbar.
Ninis Name und der Name der Tochter kommen mit aus der verschlüsselten Datei.

## Nachrichten
An 3 zufälligen Tagen pro Woche ein Umschlag, zufällig von Robbi oder Mausi (nie dreimal hintereinander dieselbe Person).
Besondere Tage und Meilensteine kommen zusätzlich.

## Impulsfragen aktualisieren
`python3 tools/fragen-vorbereiten.py impulsfragen.json data/impulsfragen.json KINDNAME`

## Neue Version veröffentlichen
In `sw.js` die Zahl in `VERSION` erhöhen, sonst sieht das Handy die Änderung nicht.
