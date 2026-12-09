# Maturaball HTL Leonding – Prototyp

Interaktive, responsive Website zum Thema **CARS: 5 Jahre auf der Überholspur**. Kirschrot `#751016`, Macaroon `#F9E076` und Luxury White `#FAFAFA` folgen der roten Variante des bereitgestellten Moodboards (Seite 1).

## Lokal starten

Im Verzeichnis `maturaball`:

```sh
npm run dev
```

Danach <http://127.0.0.1:4173> öffnen. Keine Installation und kein Build erforderlich. Alternativ kann `dist/index.html` mit einem bestehenden lokalen Webserver geöffnet werden.

## Ausprobieren

1. **Tickets & Plätze** öffnen, Stehplatz oder Sitzplatz auswählen. Direkt beim Ticketbutton im oberen Startseitenbereich und oben auf der Buchungsseite steht die Gesamtzahl der Resttickets mit Aufteilung in Steh- und Sitzplätze. Die Ticketkarten zeigen die Verfügbarkeit zusätzlich je Kategorie, die Saalauswahl je Saal. Offene Reservierungen sind abgezogen; Stornierungen geben die Plätze wieder frei. Der Beispielsitzplan bietet drei Säle, vier Tische je Saal und acht Plätze je Tisch. Pro Buchung sind bis zu sechs Tickets möglich.
2. Als Gast Namen und E-Mail angeben oder den Schülerzugang mit einer Adresse unter `htl-leonding.ac.at` bzw. einer Subdomain ausprobieren. Die Domainprüfung ist ausschließlich eine Demo, keine Authentifizierung durch die Schule.
3. Reservierung überprüfen und anfragen. Die lokale Demo-Nachricht bestätigen. Erst danach wird die Nachricht mit Zahlungsinformationen erzeugt.
4. Unter **Meine Tickets** die Reservierung wieder öffnen. **Demo-Postfach** ist auch im Footer erreichbar.
5. Unter **Admin-Demo** Buchungen suchen, nach Status filtern, Zahlungen erfassen, stornieren, Saalauslastung ansehen und CSV exportieren. Alle Kennzahlen werden aus den gespeicherten Demo-Buchungen berechnet. Unbestätigte E-Mails zählen nicht als Zahlungseingänge.

Die Admin-Demo ist absichtlich offen. Daten werden nur im Browser gespeichert. Im Datenschutzhinweis lässt sich die Demo zurücksetzen. Die Startdaten sind ausdrücklich fiktive Beispiele mit ungültigen Beispiel-E-Mail-Adressen.

## Grenzen der Demo

- Kein Backend, keine echten Accounts oder administrativen Zugriffsrechte.
- Kein E-Mail-Versand und keine Zahlungsabwicklung. Das Demo-Postfach stellt die zwei E-Mails dar; es wird keine echte Bankverbindung angezeigt.
- Keine browserübergreifende Sitzplatzsperre. Eine serverseitige, atomare Reservierung mit Ablaufzeit ist für den Echtbetrieb erforderlich. Der Prototyp erkennt Konflikte im eigenen Browserzustand, hält unbestätigte Plätze bis zur manuellen Stornierung und aktualisiert andere lokale Tabs über das Storage-Ereignis.
- Keine offiziellen Ballfotos vorhanden. Die Galerie zeigt eigene, gekennzeichnete SVG-Illustrationen. Vor Austausch sind Originaldateien, Nutzungsrechte und Fotografen-Credits erforderlich.
- Preise, Kapazitäten, Saalnamen und Saalplan sind Beispieldaten. Termin und genaue Veranstaltungsadresse stehen noch offen.
- Impressum und Datenschutzhinweise erläutern den Prototyp und müssen für den Echtbetrieb anhand des tatsächlichen Veranstalters und der eingesetzten Dienste ausgearbeitet werden.

## Gestaltung und Asset-Herkunft

- `dist/assets/grand-tourer.svg`: eigens erstellte, markenfreie Fahrzeugillustration. Das Foto des Moodboards wurde nicht übernommen.
- `dist/assets/ball-1.svg` bis `ball-3.svg`: eigens erstellte Ballillustrationen; keine tatsächlichen Fotos oder abgebildeten Gäste.
- Icon-SVGs und Schachbrettmotiv: eigens implementiert, keine fremden Bilddateien.
- Anton: <https://github.com/google/fonts/tree/main/ofl/anton> – lokal eingebunden, SIL Open Font License 1.1, Lizenz und Copyright-Vermerke unter `dist/assets/Anton-OFL.txt`.
- Poppins: <https://github.com/google/fonts/tree/main/ofl/poppins> – lokal eingebunden, SIL Open Font License 1.1, Lizenz und Copyright-Vermerke unter `dist/assets/Poppins-OFL.txt`.
- Telma: <https://www.fontshare.com/fonts/telma> – unveränderte Regular-Webfont lokal eingebunden; ITF Free Font License unter `dist/assets/Telma-FFL.txt`. Verwendung für CARS und geschwungene Überschriftenakzente.
- Schachbrettabschluss in Macaroon und Weiß sowie eigene Reifenspuren greifen die Motive des roten Moodboards auf. Fahrzeug und Ballillustrationen wurden farblich angepasst.
- Keine Filmfiguren, Filmlogos oder Fahrzeugmarken. Die endgültige Freigabe von Balltitel und Veranstalterangaben bleibt vor der realen Veröffentlichung erforderlich.
- Schulhomepage: <https://www.htl-leonding.at/>.

## Technisch

Buildless HTML/CSS/JavaScript. Einstieg: `dist/index.html`, Darstellung: `dist/styles.css` und `dist/responsive.css`, Interaktionen und Zustände: `dist/app.js`. Kein Tracking, keine extern nachgeladenen Fonts oder Bilddateien. Alle Demo-Daten liegen unter `ueberholspur-demo-v1` im localStorage. Die Demo-Anmeldung verwendet sessionStorage.

```sh
npm run check
node --test tests/booking.test.mjs
```

Die zehn Tests prüfen Buchungs- und Finanzlogik ohne Browser. Zusätzlich wurde die Darstellung in der Chrome-Geräteemulation geprüft: iPhone SE (375 × 667), iPhone 16 Pro Max (440 × 956), iPad Mini (768 × 1024 und 1024 × 768) sowie iPad Pro 13 (1032 × 1376 und 1376 × 1032). Geprüft wurden Startseite, Tablet-Menü, Ticket- und Sitzplatzauswahl, Kontaktformular, Datenschutzdialog, Galerie und mobile Admin-Tabelle. Die Sitzplatzauswahl und der Wechsel zum Kontaktformular wurden bedient. Eine Prüfung auf physischen Geräten bzw. in Safari steht aus.

Die ergänzenden Regeln in `dist/responsive.css` sorgen für eine durchgängige Tablet-Navigation bis 1100 px, eine einspaltige Buchung auf Tablets und Handys, Sitzplätze mit 44 × 44 px Touchfläche und ohne feste Bildpositionen auskommende mobile Startbereiche. Formulare verwenden mindestens 16 px Schriftgröße; die Admin-Tabelle lässt sich innerhalb ihrer eigenen Region seitlich scrollen.
