// Turns-board fixtures (docs/turns-overhaul/CHECKLIST.md, slice 0).
//
// ⚠️  HYDRATE-ONLY. These are plain data. Load them with `hydrate({ state })` from store.js — in Node
//     tests, or in a LOCALHOST preview. NEVER pass them to `dispatch` and never ship this file inside
//     js/app/ or the service-worker precache: the app talks to the PRODUCTION server from any origin
//     except localhost, so a fixture that reached the outbox could write fake technicians to the live salon.
//
// buildFixtureA() — a board in the spirit of Gemini's mockup: 11 technicians (Off, On break, in service,
//   available, Assigned), every card state, a party of 3 ("A"), a split ticket linked across two techs, an
//   awaiting-price ticket, an estimated "~" turn, a "?" turn, a half turn and bonus (wax) turns, plus
//   waiting / in-service / complete tickets for the sidebar.
// buildFixtureB() — the 15-technician stress board: one technician with 10.5 turns, a party of 3, a split
//   ticket, an Off technician who still holds a waiting customer, very long names, a null photo.
//
// Not covered here (needs the appointments store): the "Next up" appointment strip and in-lane reminders.
//
// Timestamps are "m minutes before LOCAL NOON today" — anchored to a fixed time-of-day, never to the real
// clock-time, so turn counting (which only looks at today's tickets) is stable whenever the suite runs.
// Noon gives 12h of headroom and the largest offset here is 400 min, so every timestamp stays strictly
// after midnight AND strictly ordered by m. (The earlier "Date.now() minus m, floored at 00:01 today"
// collapsed several same-tech assignments to one identical ms in the hour after midnight; the tied sort
// key then fell back to insertion order and the cumulative turn counter mis-added — a tech's turn number
// flipped with the wall-clock, e.g. 1.5 → 2. See test/turns-cards.test.js wall-clock-independent test.)
const noonToday = () => { const d = new Date(); d.setHours(12, 0, 0, 0); return d.getTime(); };
export const minsAgo = m => noonToday() - m * 60000;
const iso = ms => new Date(ms).toISOString();

export const FIXTURE_SERVICES = [
  { id: 'wped', label: 'WPedi', abbr: 'WPed', baseCost: 56 },
  { id: 'wmani', label: 'WMani Gel', abbr: 'WMaG', baseCost: 40 },
  { id: 'mped', label: 'MPedi', abbr: 'MPed', baseCost: 33 },
  { id: 'fs', label: 'Full Set', abbr: 'FS', baseCost: 80 },
  { id: 'kmani', label: 'Kid Mani', abbr: 'KM', baseCost: 25 },
  { id: 'wax', label: 'Wax', abbr: 'W', baseCost: 10 },
  { id: 'misc', label: 'Misc', abbr: 'Misc', baseCost: 0 },
];

// One assignment. `at` = minutes ago it was assigned (orders the cards left → right).
const as = (serviceId, techId, status, cost, at, extra = {}) =>
  ({ serviceId, techId, status, cost, station: extra.station || '', assignedAt: minsAgo(at), ...extra });

let _id = 0;
const entry = (name, status, assignments, mins, extra = {}) => {
  const id = ++_id;
  return { id, name, phone: '', status, checkinTime: iso(minsAgo(mins)), statusSince: minsAgo(Math.max(1, mins - 5)),
    services: [...new Set(assignments.map(a => a.serviceId))], assignments, ...extra };
};

function snapshot(staff, queue, cfgExtra = {}) {
  return { state: {
    config: {
      staff, services: FIXTURE_SERVICES, inactive_staff: [],
      turns_order: staff.map(s => s.id), turns_off: [], turns_break: [], turns_skips: [],
      bonus_services: ['wax'], half_services: [],
      ...cfgExtra,
    },
    queue,
  } };
}

export function buildFixtureA() {
  _id = 0;
  const T = (id, name) => ({ id: 't-' + id, name, photo: null });
  const staff = [T('cindy', 'Cindy'), T('annie', 'Annie'), T('lee', 'Lee'), T('thach', 'Thach'), T('lyn', 'Lyn'), T('zoey', 'Zoey'),
    T('sarah', 'Sarah H'), T('emily', 'Emily'), T('christina', 'Christina M.'), T('kevin', 'Kevin Tran'), T('mia', 'Mia Nguyen')];
  const party = { groupId: 'grp-A', groupColor: '#0f766e', groupLabel: 'Ratcliffe party' };
  const q = [
    // Lyn — 4 paid full turns, then a waiting half of a split ticket (below)
    entry('Toni Miranda', 'paid', [as('wped', 't-lyn', 'paid', 56, 300, { station: 'P5' })], 300),
    entry('Kristin Mana', 'paid', [as('wped', 't-lyn', 'paid', 56, 250, { station: 'P7' })], 250),
    entry('Sarah Stevenson', 'paid', [as('wmani', 't-lyn', 'paid', 38, 200, { station: 'M8' })], 200),
    entry('Tommy', 'paid', [as('mped', 't-lyn', 'paid', 33, 150, { station: 'P10' })], 150),
    // split ticket: one customer, two techs, both still waiting (Assigned)
    entry('Emily Torres', 'waiting', [as('wped', 't-lyn', 'waiting', 33, 12, { station: 'P8' }), as('wmani', 't-annie', 'waiting', 40, 11, { station: 'M4' })], 12),
    // Zoey — 5 full + 1 wax bonus
    entry('Vicky Allen', 'paid', [as('wped', 't-zoey', 'paid', 43, 280)], 280),
    entry('Kaitlyn Roe', 'paid', [as('wped', 't-zoey', 'paid', 43, 230)], 230),
    entry('Bailey Seles', 'paid', [as('wmani', 't-zoey', 'paid', 48, 180)], 180),
    entry('Ron Mangus', 'paid', [as('wped', 't-zoey', 'paid', 33, 120)], 120),
    entry('Elena Cruz', 'paid', [as('wax', 't-zoey', 'paid', 18, 90)], 90),
    // party of 3 (A): in service, done (Zoey), awaiting price (Cindy)
    entry('Wendy Ratcliffe', 'inservice', [as('fs', 't-thach', 'inservice', 80, 40, { station: 'M11' })], 40, party),
    entry("Wendy's Daughter", 'complete', [as('mped', 't-zoey', 'complete', 33, 45, { station: 'P5' })], 45, party),
    entry('Wendy Jr', 'complete', [as('kmani', 't-cindy', 'complete', 0, 50, { awaitingPrice: true })], 50, party),
    // Cindy — a paid half turn ($25) and a done-unpaid full
    entry('Rae Park', 'paid', [as('kmani', 't-cindy', 'paid', 25, 220)], 220),
    entry('Gus Lim', 'complete', [as('fs', 't-cindy', 'complete', 75, 130)], 130),
    // Kevin in service; Thach second customer waiting
    entry('Ben Ortiz', 'inservice', [as('wped', 't-kevin', 'inservice', 60, 25, { station: 'P2' })], 25),
    // Christina — done but unpriced → estimated "~" turn (counts via base price)
    entry('Dana Fox', 'complete', [as('wmani', 't-christina', 'complete', 0, 70)], 70),
    // Annie — a service with no price and no base price → "?" (cannot be counted yet)
    entry('Pat Lo', 'waiting', [as('misc', 't-annie', 'waiting', 0, 8)], 8),
    // Lee — one big paid ticket
    entry('Carl Wu', 'paid', [as('fs', 't-lee', 'paid', 90, 260)], 260),
    // sidebar-only guests (no technician yet)
    entry('Sophia R.', 'waiting', [], 6, { services: ['wped'] }),
    entry('Maya Lin', 'waiting', [], 3, { services: ['wped', 'wmani'] }),
  ];
  return snapshot(staff, q, { turns_off: ['t-sarah'], turns_break: ['t-emily'] });
}

export function buildFixtureB() {
  _id = 100;
  const names = ['Cindy', 'Annie', 'Lee', 'Thach', 'Lyn', 'Zoey', 'Sarah H', 'Emily', 'Christina M.', 'Kevin Tran', 'Mia Nguyen',
    'Alexandria Montgomery-Hernandez', 'Bao', 'Priya Raghunathan', 'Jo'];
  const staff = names.map((n, i) => ({ id: 'b' + (i + 1), name: n, photo: null }));
  const q = [];
  // b5 "Lyn": 10 paid full turns + 1 done half = 10.5 total (the widest turn count the board must hold)
  for (let i = 0; i < 10; i++) q.push(entry('Lyn client ' + (i + 1), 'paid', [as('wped', 'b5', 'paid', 56, 400 - i * 20)], 400 - i * 20));
  q.push(entry('Lyn client half', 'complete', [as('kmani', 'b5', 'complete', 25, 30)], 30));
  // a party of 3 spread across b1, b2, b3
  const party = { groupId: 'grp-B', groupColor: '#b45309', groupLabel: 'Torres party' };
  q.push(entry('Maria Torres', 'inservice', [as('wped', 'b1', 'inservice', 56, 35)], 35, party));
  q.push(entry('Lucia Torres', 'waiting', [as('wmani', 'b2', 'waiting', 40, 10)], 10, party));
  q.push(entry('Rosa Torres', 'complete', [as('mped', 'b3', 'complete', 33, 60)], 60, party));
  // a split ticket: one customer, two techs
  q.push(entry('Nadia Cho', 'waiting', [as('wped', 'b8', 'waiting', 56, 14), as('wmani', 'b9', 'waiting', 40, 13)], 14));
  // an OFF technician (b7) who still holds a waiting customer (must stay visible when Off techs are hidden)
  q.push(entry('Holding Hannah', 'waiting', [as('wped', 'b7', 'waiting', 56, 9)], 9));
  // spread a few more across the roster
  [['b4', 'Greg', 'inservice'], ['b6', 'Hana', 'complete'], ['b10', 'Ivan', 'paid'], ['b11', 'June', 'paid'], ['b12', 'Kai', 'inservice'], ['b13', 'Lena', 'waiting'], ['b14', 'Moe', 'complete']]
    .forEach(([t, n, st], i) => q.push(entry(n, st, [as(i % 2 ? 'mped' : 'wped', t, st, i % 2 ? 33 : 56, 100 - i * 8)], 100 - i * 8)));
  q.push(entry('Waiting Wanda', 'waiting', [], 4, { services: ['wped'] }));
  q.push(entry('Waiting Will', 'waiting', [], 2, { services: ['wmani', 'wped'] }));
  return snapshot(staff, q, { turns_off: ['b7'], turns_break: ['b15'] });
}
