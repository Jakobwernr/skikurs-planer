// Skikurs-Planer – reine Logik. Läuft im Browser (skikurs.html) und mit Node.
// Selbsttest: node planer.js            Zusammenfassung echter Daten: node planer.js orders.csv
const MAX_TN = 10; // zwei Lehrkräfte betreuen maximal zehn Teilnehmer
const LEVELS = ['Rookie', 'Advanced', 'Pro'];
const LIC = ['H', 'C', 'B', 'A']; // Helfer < C- < B- < A-Lizenz

function parseCSV(text, sep = ',') {
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c !== '"') f += c;
      else if (text[i + 1] === '"') { f += '"'; i++; }
      else q = false;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

// Squarespace-Export → Kurse + Teilnehmer (nur bezahlt, ohne Storno/Vollerstattung)
function readOrders(text) {
  const [head = [], ...rows] = parseCSV(text.replace(/^﻿/, '')).filter(r => r.length > 1);
  const col = prefix => {
    const i = head.findIndex(h => h.trim().startsWith(prefix));
    return r => (i < 0 ? '' : r[i] || '').trim();
  };
  const c = {
    order: col('Order ID'), status: col('Financial Status'), total: col('Total'), refunded: col('Amount Refunded'),
    created: col('Created at'), item: col('Lineitem name'), variant: col('Lineitem variant'),
    itemStatus: col('Lineitem fulfillment status'), billMail: col('Email'),
    name: col('Product Form: Name'), day: col('Product Form: Geburtstag (Tag'), month: col('Product Form: Geburtstag (Monat'),
    year: col('Product Form: Geburtstag (Jahr'), mail: col('Product Form: E-Mail'), phone: col('Product Form: Telefon'),
    address: col('Product Form: Adresse'), disc: col('Product Form: Ski oder Snowboard'), level: col('Product Form: Kursklasse'),
    note: col('Product Form: Bemerkungen'), self: col('Product Form: Wollen Sie selbst'),
  };
  const courses = {}, people = [], seen = {};
  let order = null; // Folgezeilen einer Bestellung haben leere Kopfdaten
  for (const r of rows) {
    if (c.status(r)) order = r;
    if (!order || !c.name(r)) continue;
    const st = c.status(order).toUpperCase();
    const total = parseFloat(c.total(order)) || 0, back = parseFloat(c.refunded(order)) || 0;
    // "refunded" ist bei Squarespace oft nur eine Teilerstattung (z. B. Selbstfahrer) → nur Vollerstattung/Storno fliegt raus
    if (!['PAID', 'REFUNDED', 'PARTIALLY_REFUNDED'].includes(st) || c.itemStatus(r) === 'cancelled' || (total > 0 && back >= total)) continue;

    const item = c.item(r), m = item.match(/^(\d{2})\.(\d{2})\.(\d{4})/);
    const created = c.created(order), season = +created.slice(0, 4) + (+created.slice(5, 7) >= 7 ? 1 : 0);
    const key = m ? item : `${item} (Saison ${season})`;
    courses[key] ||= { key, date: m ? `${m[3]}-${m[2]}-${m[1]}` : '', fallback: `${m ? m[3] : season}-01-15` };

    const [d, mo, y] = [c.day(r), c.month(r), c.year(r)].map(Number);
    const name = c.name(r).replace(/\s+/g, ' ');
    let id = `${c.order(r) || c.order(order)}-${name}`;
    seen[id] = (seen[id] || 0) + 1;
    if (seen[id] > 1) id += `-${seen[id]}`;
    people.push({
      id, course: key, order: c.order(r) || c.order(order), name, created: created.slice(0, 10),
      birth: y > 1900 && mo && d ? `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}` : '',
      variant: c.variant(r),
      disc: /snow/i.test(c.disc(r)) ? 'Snowboard' : 'Ski',
      level: LEVELS.find(l => c.level(r).startsWith(l)) || 'Rookie',
      note: c.note(r), self: !!c.self(r),
      phone: c.phone(r).replace(/^'/, ''), email: c.mail(r) || c.billMail(order), address: c.address(r),
      wishes: [],
    });
  }
  const when = k => k.date || k.fallback;
  return { courses: Object.values(courses).sort((a, b) => when(b).localeCompare(when(a))), people };
}

// Von Hand änderbare Felder. Änderungen liegen getrennt von der CSV und überstehen deshalb jeden neuen Import.
const FIELDS = ['name', 'birth', 'disc', 'level', 'self', 'phone', 'email', 'note'];
const plain = v => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim() : v);

function applyEdits(people, edits, manual) {
  return [...people.map(p => ({ ...p, ...edits[p.id] })), ...manual.map(p => ({ ...p, wishes: [] }))];
}

// Was ist in der neuen CSV anders als in der bisherigen?
function diffPeople(before, after) {
  const a = new Map(before.map(p => [p.id, p])), b = new Map(after.map(p => [p.id, p]));
  return {
    added: after.filter(p => !a.has(p.id)),
    removed: before.filter(p => !b.has(p.id)),
    changed: after.filter(p => a.has(p.id)).map(p => {
      const old = a.get(p.id);
      return { p, old, fields: FIELDS.filter(f => plain(old[f]) !== plain(p[f])) };
    }).filter(x => x.fields.length),
  };
}

// ToDos aus vorlage.js + Änderungen des Nutzers: geänderte Felder, eigene Einträge, { off: true } = gelöscht.
// Eigene Einträge mit course gelten nur für diesen Kurs.
function mergeTodos(base, changes, course) {
  const own = Object.keys(changes).filter(id => !base.some(t => t.id === id)).map(id => ({ id, own: true }));
  return [...base, ...own].map(t => ({ ...t, ...changes[t.id] }))
    .filter(t => !t.off && (!t.course || t.course === course)).sort((a, b) => a.days - b.days);
}

function ageAt(birth, date) {
  if (!birth || !date) return null;
  const [y, m, d] = birth.split('-').map(Number), [Y, M, D] = date.split('-').map(Number);
  return Y - y - (M < m || (M === m && D < d) ? 1 : 0);
}

const isKid = (p, date) => { const a = ageAt(p.birth, date); return a == null ? /^Kind/.test(p.variant) : a < 16; };

const tokens = s => String(s || '').toLowerCase().split(/[^\p{L}]+/u).filter(t => t.length >= 2);

// gleich oder (ab 5 Buchstaben) genau ein Tippfehler: "Biekert" ≈ "Biegert"
function near(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}

// Wer wird im Freitext genannt? Voller Name (auch verdreht/vertippt) = sicher,
// nur ein eindeutiger Namensteil ("Emil Gruber" → einziger Emil) = unsicher.
function matchNames(text, people, selfId) {
  const nt = tokens(text);
  if (!nt.length) return [];
  const count = {};
  people.forEach(p => new Set(tokens(p.name)).forEach(t => (count[t] = (count[t] || 0) + 1)));
  const out = [];
  for (const p of people) {
    if (p.id === selfId) continue;
    const pt = tokens(p.name), hits = pt.filter(t => nt.some(n => near(n, t)));
    if (pt.length >= 2 && hits.length === pt.length) out.push({ id: p.id, sure: true });
    else if (hits.some(t => t.length >= 3 && count[t] === 1 && nt.includes(t))) out.push({ id: p.id, sure: false });
  }
  return out;
}

function linkWishes(people) {
  people.forEach(p => (p.wishes = matchNames(p.note, people, p.id)));
  return people;
}

const majority = arr => {
  const n = {};
  arr.forEach(x => (n[x] = (n[x] || 0) + 1));
  return Object.keys(n).sort((a, b) => n[b] - n[a])[0];
};

// Disziplin → Niveau → (wenn zu groß) Kinder/Erwachsene → nach Alter auf Gruppen verteilen.
// Wunsch-Partner mit gleicher Disziplin und gleichem Niveau bleiben zusammen.
// soft = Wunschgröße; bis max wird nur aufgefüllt, wenn für die Wunschgröße die Lehrkräfte-Paare (pairs) fehlen.
function buildGroups(people, date, { soft = MAX_TN, max = MAX_TN, pairs = {} } = {}) {
  const byId = Object.fromEntries(people.map(p => [p.id, p]));
  const root = Object.fromEntries(people.map(p => [p.id, p.id]));
  const find = id => (root[id] === id ? id : (root[id] = find(root[id])));
  for (const p of people) for (const w of p.wishes) {
    const q = byId[w.id];
    if (q && q.disc === p.disc && q.level === p.level) root[find(p.id)] = find(q.id);
  }
  const clusters = {};
  people.forEach(p => (clusters[find(p.id)] ||= []).push(p));
  const age = p => ageAt(p.birth, date) ?? (isKid(p, date) ? 10 : 35);
  const avg = c => c.reduce((s, p) => s + age(p), 0) / c.length;
  const band = ms => (ms.every(p => isKid(p, date)) ? 'Kinder' : ms.some(p => isKid(p, date)) ? 'gemischt' : 'Erwachsene');

  const split = (cs, disc, level, limit) => {
    const parts = {}, out = [];
    // Rookies nie Kinder und Erwachsene mischen, sonst nur trennen, wenn es ohnehin mehrere Gruppen werden
    if (cs.flat().length <= limit && level !== 'Rookie') parts.all = cs;
    else cs.forEach(c => (parts[c.filter(p => isKid(p, date)).length * 2 > c.length ? 'kid' : 'adult'] ||= []).push(c));
    for (const list of Object.values(parts)) {
      const size = list.flat().length, k = Math.ceil(size / limit), target = Math.ceil(size / k);
      list.sort((a, b) => avg(a) - avg(b));
      const chunks = [[]];
      for (const c of list) {
        const cur = chunks[chunks.length - 1], n = cur.length + c.length;
        // neue Gruppe nur, wenn das Limit sonst reißt oder die geplante Gruppenzahl k noch nicht erreicht ist
        if (cur.length && (n > limit || (n > target && chunks.length < k))) chunks.push([...c]);
        else cur.push(...c);
      }
      chunks.forEach((ms, i) => out.push({
        id: Math.random().toString(36).slice(2, 9),
        title: `${disc} · ${level} · ${band(ms)}${chunks.length > 1 ? ` ${i + 1}` : ''}`,
        disc, level, members: ms.map(p => p.id), teachers: [],
      }));
    }
    return out;
  };
  const groups = [];
  for (const disc of ['Ski', 'Snowboard']) {
    const buckets = {};
    Object.values(clusters).filter(c => c[0].disc === disc).forEach(c => (buckets[c[0].level] ||= []).push(c));
    const make = limit => Object.entries(buckets).flatMap(([level, cs]) => split(cs, disc, level, limit));
    let gs = make(soft);
    if (pairs[disc] != null && gs.length > pairs[disc]) gs = make(max);
    groups.push(...gs);
  }
  const rank = g => (g.disc === 'Ski' ? 0 : 10) + LEVELS.indexOf(g.level);
  return groups.sort((a, b) => rank(a) - rank(b));
}

// Runde 1: höchste Lizenz an die anspruchsvollste Gruppe, Runde 2: zweite Lehrkraft (niedrigste Lizenz) dazu.
function assignTeachers(groups, teachers) {
  const free = teachers.filter(t => t.on);
  groups.forEach(g => (g.teachers = []));
  const fits = (t, g) => (g.disc === 'Snowboard' ? t.board : t.ski);
  const score = t => LIC.indexOf(t.lic) * 2 - (t.ski && t.board ? 1 : 0); // Allrounder für andere Gruppen aufheben
  const take = (g, best) => {
    const c = free.filter(t => fits(t, g));
    if (!c.length) return false;
    const t = c.reduce((a, b) => (best(score(b), score(a)) ? b : a));
    free.splice(free.indexOf(t), 1);
    g.teachers.push(t.id);
    return true;
  };
  const order = groups.filter(g => g.members.length)
    .sort((a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level) || b.members.length - a.members.length);
  order.forEach(g => take(g, (b, a) => b > a));
  order.forEach(g => take(g, (b, a) => b < a));
  return groups; // übrige Lehrkräfte bleiben frei (Springer / manuell zuteilen)
}

// Aus Excel/Sheets kopierte Verfügbarkeit (Name | Vorname | … | X) → wer dabei ist.
// Zeile zählt als „dabei“, wenn eine Zelle nur ein Kreuz enthält (X, x oder A = Ansprechpartner, plant das Event); Kopfzeilen fallen so raus.
function readAvailability(text, teachers) {
  const on = new Set(), fresh = [], words = s => s.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  let rows = 0;
  for (const r of parseCSV(text.replace(/\r?\n$/, ''), '\t')) {
    const cells = r.map(c => c.trim()), names = cells.filter(c => c.length > 2);
    if (!names.length) continue;
    rows++;
    if (!cells.some(c => /^[xa]$/i.test(c))) continue; // Zahlen (Zeile „Anzahl“) zählen nicht
    const tok = new Set(names.flatMap(words));
    const t = teachers.find(t => t.name && words(t.name).every(w => tok.has(w)));
    if (t) on.add(t.id);
    else fresh.push(names.length === 2 ? `${names[1]} ${names[0]}` : names.join(' '));
  }
  return { on, fresh, rows };
}

const Planer = { MAX_TN, LEVELS, LIC, FIELDS, plain, applyEdits, diffPeople, mergeTodos, parseCSV, readAvailability, readOrders, ageAt, isKid, matchNames, linkWishes, majority, buildGroups, assignTeachers };
if (typeof module !== 'undefined') module.exports = Planer;

function selfTest(file) {
  const assert = require('assert');
  const K = '09.01.2027 | Tageskurs Allgäu';
  const head = ['Order ID', 'Email', 'Financial Status', 'Total', 'Amount Refunded', 'Created at', 'Lineitem name', 'Lineitem variant',
    'Lineitem fulfillment status', 'Product Form: Name', 'Product Form: Geburtstag (Tag - TT)', 'Product Form: Geburtstag (Monat - MM)',
    'Product Form: Geburtstag (Jahr - JJJJ)', 'Product Form: Ski oder Snowboard', 'Product Form: Kursklasse (persönliche Einschätzung)',
    'Product Form: Bemerkungen', 'Product Form: Wollen Sie selbst ins Skigebiet fahren?  '];
  const row = (...v) => v.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',');
  const kid = 'Kinder (5 - 15 Jahre)', adv = 'Advanced (Fortgeschritten)';
  const lines = [row(...head),
    row(1, 'a@x.de', 'PAID', 150, '0.00', '2026-11-29 16:52', K, kid, 'pending', 'Emil Huber', '02', '09', 2017, 'Ski', adv, 'Leon Huber\nMax Berger', ''),
    row(1, '', '', '', '', '', K, kid, 'pending', 'Leon Huber', '10', '07', 2019, 'Ski', adv, '', ''),
    row(2, 'b@x.de', 'refunded', 75, '15.00', '2026-11-29', K, kid, 'pending', 'Berger Max', '28', '04', 2016, 'Ski', adv, 'In eine Gruppe mit "Emil Gruber"', 'Ich bestätige'),
    row(3, 'c@x.de', 'refunded', 75, '75.00', '2026-11-20', K, kid, 'pending', 'Weg Fall', '01', '01', 2016, 'Ski', adv, '', ''),
    row(4, 'd@x.de', 'PAID', 75, '0.00', '2026-11-20', K, kid, 'cancelled', 'Storno Kind', '01', '01', 2016, 'Ski', adv, '', ''),
    row(5, 'e@x.de', 'PAID', 95, '0.00', '2026-11-20', K, 'Erwachsen (18+ Jahre)', 'pending', 'Bo Arder', '01', '01', 1980, 'Snowboard', 'Rookie (Einsteiger)', '', ''),
    row(6, 'f@x.de', 'PAID', 95, '0.00', '2025-11-20', '17.01.2026 | Tageskurs Allgäu', kid, 'pending', 'Alt Kurs', '01', '01', 2015, 'Ski', adv, '', ''),
    ...Array.from({ length: 12 }, (_, i) => row(10 + i, 'k@x.de', 'PAID', 75, '0.00', '2026-11-01', K, kid, 'pending',
      `Kind ${String.fromCharCode(65 + i)}x`, '01', '01', 2012 + (i % 5), 'Ski', adv, '', '')),
  ];
  const { courses, people } = readOrders('﻿' + lines.join('\r\n'));
  assert.deepStrictEqual(courses.map(c => c.key), [K, '17.01.2026 | Tageskurs Allgäu']);
  const ps = linkWishes(people.filter(p => p.course === K));
  const by = n => ps.find(p => p.name === n);
  assert.strictEqual(ps.length, 16);
  assert(!by('Weg Fall') && !by('Storno Kind'), 'Storno/Vollerstattung raus');
  assert(by('Berger Max').self && by('Emil Huber').note.includes('\n'));
  assert.strictEqual(ageAt(by('Emil Huber').birth, courses[0].date), 9);
  assert.deepStrictEqual(by('Emil Huber').wishes, [{ id: by('Leon Huber').id, sure: true }, { id: by('Berger Max').id, sure: true }]);
  assert.deepStrictEqual(by('Berger Max').wishes, [{ id: by('Emil Huber').id, sure: false }]);
  const groups = buildGroups(ps, courses[0].date);
  const all = groups.flatMap(g => g.members);
  assert.strictEqual(new Set(all).size, ps.length);
  assert.strictEqual(all.length, ps.length);
  assert(groups.every(g => g.members.length <= MAX_TN));
  const gOf = id => groups.find(g => g.members.includes(id));
  assert.strictEqual(gOf(by('Emil Huber').id), gOf(by('Berger Max').id));
  assert.strictEqual(gOf(by('Leon Huber').id), gOf(by('Berger Max').id));
  assert.strictEqual(gOf(by('Bo Arder').id).disc, 'Snowboard');
  // Wunschgröße 5: 15 Ski-Advanced → 3 Gruppen; nur 2 Ski-Paare da → bis Maximalgröße auffüllen → 2 Gruppen
  const ski = o => buildGroups(ps, courses[0].date, o).filter(g => g.disc === 'Ski');
  assert.strictEqual(ski({ soft: 5, max: 10 }).length, 3);
  assert(ski({ soft: 5, max: 10 }).every(g => g.members.length <= 5));
  assert.strictEqual(ski({ soft: 5, max: 10, pairs: { Ski: 3 } }).length, 3);
  assert.strictEqual(ski({ soft: 5, max: 10, pairs: { Ski: 2 } }).length, 2);
  const T = [{ id: 'a', ski: true, lic: 'A', on: true }, { id: 'h', ski: true, lic: 'H', on: true },
    { id: 's', board: true, lic: 'C', on: true }, { id: 'x', ski: true, lic: 'B', on: false }];
  assignTeachers(groups, T);
  assert.deepStrictEqual(gOf(by('Bo Arder').id).teachers, ['s']);
  // Rookies: Kind und Erwachsener landen getrennt, auch wenn alle in eine Gruppe passen würden
  const rk = (id, birth) => ({ id, birth, disc: 'Ski', level: 'Rookie', variant: '', wishes: [] });
  assert.strictEqual(buildGroups([rk('k', '2018-01-01'), rk('e', '1980-01-01')], courses[0].date).length, 2);
  assert(!groups.some(g => g.teachers.includes('x')));
  // Änderungen von Hand liegen über der CSV; der Vergleich zweier CSV-Stände findet neu / weg / geändert
  const eh = by('Emil Huber'), hand = { id: 'm-1', manual: true, course: K, name: 'Hand Angelegt', disc: 'Ski', level: 'Pro', note: '' };
  const mixed = applyEdits(ps, { [eh.id]: { level: 'Pro' } }, [hand]);
  assert.strictEqual(mixed.length, ps.length + 1);
  assert.strictEqual(mixed.find(p => p.id === eh.id).level, 'Pro');
  assert.strictEqual(eh.level, 'Advanced', 'CSV-Daten bleiben unverändert');
  const d = diffPeople(ps, [...ps.filter(p => p.name !== 'Bo Arder').map(p => (p === eh ? { ...p, level: 'Pro', note: p.note.replace(/\n/g, '\r\n') } : p)), hand]);
  assert.deepStrictEqual([d.added.map(p => p.name), d.removed.map(p => p.name), d.changed.map(x => [x.p.name, x.fields])],
    [['Hand Angelegt'], ['Bo Arder'], [['Emil Huber', ['level']]]]);
  assert.deepStrictEqual(diffPeople(ps, ps), { added: [], removed: [], changed: [] });
  const base = [{ id: 'x', days: -14, title: 'X' }, { id: 'y', days: -1, title: 'Y' }, { id: 'z', days: 0, title: 'Z' }];
  const td = mergeTodos(base, { x: { title: 'X neu' }, z: { off: true }, n1: { title: 'N1', days: -2 }, n2: { title: 'N2', days: 0, course: 'anderer' } }, K);
  assert.deepStrictEqual(td.map(t => t.title), ['X neu', 'N1', 'Y']);
  const team = [{ id: 'a', name: 'Jannis Klang' }, { id: 'b', name: 'Melvin Klang' }, { id: 'c', name: 'Timo Liebrich' }];
  const av = readAvailability('Name\tVorname\t"Tageskurs\nAlpin"\nKlang\tJannis\t\nKlang\tMelvin\tX\nLiebrich\tTimo\tx\nHeller\tDaniela\tX\nNeu\tOhne\t\nAnzahl\t\t23\n', team);
  assert([...av.on].join() === 'b,c' && av.fresh.join() === 'Daniela Heller', 'Verfügbarkeit');
  console.log('Selbsttest ok');

  if (!file) return;
  const real = readOrders(require('fs').readFileSync(file, 'utf8'));
  const cur = real.courses[0], rp = linkWishes(real.people.filter(p => p.course === cur.key));
  const name = id => rp.find(p => p.id === id).name;
  console.log(`\n${cur.key}: ${rp.length} Teilnehmer`);
  for (const g of buildGroups(rp, cur.date || cur.fallback)) console.log(`  ${g.title} (${g.members.length}): ${g.members.map(name).join(', ')}`);
  for (const p of rp) for (const w of p.wishes) console.log(`  Wunsch ${p.name} → ${name(w.id)}${w.sure ? '' : ' (unsicher)'}`);
}

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) selfTest(process.argv[2]);
