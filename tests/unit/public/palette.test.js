// FR11 US11-1: the pure helpers of public/js/palette.js, run in a sandbox without a browser
// (like ui.test.js). The dialog itself is tested in the browser (tests/e2e/fr11-search.spec.js).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const PALETTE_FILE = path.join(__dirname, '../../../public/js/palette.js');

function loadPalette() {
  const sandbox = {};
  vm.createContext(sandbox);
  return vm.runInContext(`${fs.readFileSync(PALETTE_FILE, 'utf8')}\npalette;`, sandbox);
}

const plain = (text) => ({ text, isMatch: false });
const match = (text) => ({ text, isMatch: true });

describe('public/js/palette.js', () => {
  const palette = loadPalette();

  // US11-1 AC2 "match highlighted": the title cut into matching and non-matching parts.
  // Equivalence classes: match in the middle / at the start / at the end / several times /
  // different case / no match / empty query / characters that mean something in a RegExp.
  it.each([
    {
      name: 'in the middle',
      text: 'Design the home page',
      query: 'home',
      expected: [plain('Design the '), match('home'), plain(' page')],
    },
    {
      name: 'at the start',
      text: 'Home page',
      query: 'home',
      expected: [match('Home'), plain(' page')],
    },
    {
      name: 'at the end',
      text: 'Design home',
      query: 'home',
      expected: [plain('Design '), match('home')],
    },
    { name: 'the whole text', text: 'home', query: 'HOME', expected: [match('home')] },
    {
      name: 'several times',
      text: 'a to a',
      query: 'a',
      expected: [match('a'), plain(' to '), match('a')],
    },
    {
      name: 'different case keeps the title’s own case',
      text: 'HOME page',
      query: 'home',
      expected: [match('HOME'), plain(' page')],
    },
    {
      name: 'no match',
      text: 'Write the guide',
      query: 'home',
      expected: [plain('Write the guide')],
    },
    {
      name: 'empty query',
      text: 'Write the guide',
      query: '',
      expected: [plain('Write the guide')],
    },
    {
      name: 'RegExp characters are literal',
      text: 'Fix (draft) 100%',
      query: '(draft)',
      expected: [plain('Fix '), match('(draft)'), plain(' 100%')],
    },
  ])('US11-1 highlightParts: $name', ({ text, query, expected }) => {
    expect(palette.highlightParts(text, query)).toEqual(expected);
  });

  it('US11-1 AC2 groupsFor builds a Tasks group and a Projects group with links', () => {
    const groups = palette.groupsFor({
      query: 'web',
      tasks: [
        { id: 7, title: 'Website copy', status: 'DONE', projectId: 1, projectName: 'Website' },
      ],
      projects: [{ id: 1, name: 'Website' }],
    });

    expect(groups).toEqual([
      {
        label: 'Tasks',
        items: [
          {
            id: 'palette-task-7',
            label: 'Website copy',
            href: 'task.html?id=7',
            meta: 'Website',
            status: 'DONE',
          },
        ],
      },
      {
        label: 'Projects',
        items: [{ id: 'palette-project-1', label: 'Website', href: 'project.html?id=1' }],
      },
    ]);
  });

  it('US11-1 groupsFor leaves out a group with no items', () => {
    const groups = palette.groupsFor({
      query: 'web',
      tasks: [],
      projects: [{ id: 2, name: 'Web' }],
    });

    expect(groups.map((group) => group.label)).toEqual(['Projects']);
    expect(palette.groupsFor({ query: 'x', tasks: [], projects: [] })).toEqual([]);
  });

  it('US11-1 waits 150 ms after the last key before searching (debounce)', () => {
    expect(palette.DEBOUNCE_MS).toBe(150);
  });
});
