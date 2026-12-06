// FR12: the pure helpers of public/js/bell.js, run in a sandbox without a browser. The popover
// and the pages are tested in the browser (tests/e2e/fr12-notifications.spec.js).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const BELL_FILE = path.join(__dirname, '../../../public/js/bell.js');
const { groupByDay, formatAge } = vm.runInContext(
  `${fs.readFileSync(BELL_FILE, 'utf8')}\nbell;`,
  vm.createContext({}),
);

const NOW = new Date(2026, 11, 6, 15, 0, 0); // local time, like the user's clock
const ago = ({ days = 0, hours = 0, minutes = 0, seconds = 0 }) =>
  new Date(2026, 11, 6 - days, 15 - hours, -minutes, -seconds).toISOString();

describe('public/js/bell.js', () => {
  // Boundary values around each change of unit
  it.each([
    ['0 s', ago({}), 'Just now'],
    ['59 s', ago({ seconds: 59 }), 'Just now'],
    ['1 min', ago({ minutes: 1 }), '1m ago'],
    ['59 min', ago({ minutes: 59 }), '59m ago'],
    ['1 h', ago({ hours: 1 }), '1h ago'],
    ['23 h', ago({ hours: 23 }), '23h ago'],
    ['1 day', ago({ days: 1 }), '1d ago'],
    ['6 days', ago({ days: 6 }), '6d ago'],
    ['7 days', ago({ days: 7 }), '29 Nov'],
    ['a server clock slightly ahead', ago({ seconds: -5 }), 'Just now'],
  ])('US12-2 formatAge: %s', (_name, createdAt, expected) => {
    expect(formatAge(createdAt, NOW)).toBe(expected);
  });

  it('US12-2 groupByDay splits at local midnight and leaves out empty groups', () => {
    const midnight = { id: 1, createdAt: new Date(2026, 11, 6, 0, 0, 0).toISOString() };
    const lateYesterday = { id: 2, createdAt: new Date(2026, 11, 5, 23, 59, 59).toISOString() };

    expect(groupByDay([midnight, lateYesterday], NOW)).toEqual([
      { label: 'Today', items: [midnight] },
      { label: 'Earlier', items: [lateYesterday] },
    ]);
    expect(groupByDay([lateYesterday], NOW).map(({ label }) => label)).toEqual(['Earlier']);
    expect(groupByDay([], NOW)).toEqual([]);
  });
});
