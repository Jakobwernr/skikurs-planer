// Was diese Version von der Tageskurs-Version unterscheidet: Name, Speicherplatz im Browser, ToDos, Mail.
// index.html und planer.js sind in beiden Ordnern identisch.
const VORLAGE = {
  name: 'Allgemeine Vorlage',
  key: 'skikurs-planer-generell',
  todos: [
    { id: 'merkle', days: -14, when: '1–2 Wochen vorher', title: 'Busunternehmen Bescheid geben', text: 'Reiseziel und Zeiten bestätigen · z. B. Merkle Reisen, +49 171 3850694, tmerkle@merkle-reisen.de' },
    { id: 'bus', days: -2, title: 'Busse beim Skigebiet voranmelden', text: 'Reservierter Bereich direkt vor dem Kinderland, oberer Parkplatz · Nesselwang 08361 1270, info@alpspitzbahn.de · Oberjoch 08324 9933990, info@bho-ag.de' },
    { id: 'geld', days: -2, title: 'Geld für den Kurstag klären, Namensschilder drucken lassen' },
    { id: 'kinderland', days: -2, when: '1–2 Tage vorher', title: 'Anmeldung Skikinderland / Skischule', text: 'Nesselwang 08361 752, info@skischule-nesselwang.de · Oberjoch 08324 8787, info@skischule-ostrachtal.de' },
    { id: 'mail', days: -2, when: '1–2 Tage vorher', title: 'Info-Mail an alle Teilnehmer', text: 'Vorlage und Adressen weiter unten' },
    { id: 'team', days: -1, title: 'Gruppeneinteilung fertig machen, Teamsitzung' },
    { id: 'karten', days: 0, when: 'Kurstag ab 8:00', title: 'Liftkarten bestellen', text: 'Nesselwang 08361 1270 · Oberjoch 08324 93399-23' },
    { id: 'vorort', days: 0, title: 'Vor Ort', text: 'Karten einsammeln · Kinderland organisieren · Gruppenfotos · Ansprechpartner im Bus · Selbstfahrer empfangen' },
  ],
  mail: `Hallo liebe Kursteilnehmer,

übermorgen ist es endlich soweit – der Tageskurs in [Skigebiet] findet statt!

Wir treffen uns um [Uhrzeit] am [Treffpunkt], so dass wir pünktlich um [Uhrzeit] losfahren können. Von ca. [Uhrzeit] – [Uhrzeit] machen wir eine gemeinsame Mittagspause [Ort]. Die Rückkehr ist um circa [Uhrzeit] geplant.

Wer selbst anreist, kann auf einem der Parkplätze der Bergbahnen parken. Wir treffen uns um [Uhrzeit] am [Treffpunkt im Skigebiet], dort wird unser Reisebus parken.

Wir freuen uns auf eine lehrreiche und spaßige Zeit auf den Pisten! Bitte gebt diese Infos auch an die von euch mit angemeldeten Teilnehmer weiter.

Viele Grüße und bis bald,
Euer [Name]`,
};
