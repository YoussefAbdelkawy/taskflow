// FR11 (US11-1): SearchService is a Facade. The command palette asks ONE method,
// search(user, text), and the service talks to the task and project repositories behind it.
// The two repositories are test doubles that record what they were asked and return fixed
// rows, so these tests check the facade's own rules: what it passes down, what it returns,
// and which search text it accepts. The SQL (access, LIKE escaping) is tested in
// tests/integration/repositories/*.fr11.test.js.
const SearchService = require('../../../src/business/services/SearchService');
const { ValidationError } = require('../../../src/business/errors/AppError');

const karim = { id: 2, name: 'Karim' };
const MAX_RESULTS = 8; // US11-1 AC2: at most 8 per group

const TASK_ROWS = [
  { id: 1, title: 'Design the home page', status: 'TO_DO', projectId: 1, projectName: 'Website' },
];
const PROJECT_ROWS = [{ id: 1, name: 'Website' }];

// A fake repository method: remembers every call, answers with the given rows
function recorder(rows) {
  const fake = (args) => {
    fake.calls.push(args);
    return rows.map((row) => ({ ...row }));
  };
  fake.calls = [];
  return fake;
}

describe('SearchService (FR11 Facade)', () => {
  let taskRepository;
  let projectRepository;
  let service;

  beforeEach(() => {
    taskRepository = { searchByTitle: recorder(TASK_ROWS) };
    projectRepository = { searchByName: recorder(PROJECT_ROWS) };
    service = new SearchService({ taskRepository, projectRepository });
  });

  it('US11-1 returns the matching tasks and projects as two groups', () => {
    expect(service.search(karim, 'home')).toEqual({
      query: 'home',
      tasks: TASK_ROWS,
      projects: PROJECT_ROWS,
    });
  });

  it('US11-1 AC1 asks both repositories with the logged-in user id, so only accessible items come back', () => {
    service.search(karim, 'home');

    expect(taskRepository.searchByTitle.calls).toEqual([
      { userId: karim.id, text: 'home', limit: MAX_RESULTS },
    ]);
    expect(projectRepository.searchByName.calls).toEqual([
      { userId: karim.id, text: 'home', limit: MAX_RESULTS },
    ]);
  });

  it('US11-1 AC2 asks for at most 8 items per group', () => {
    service.search(karim, 'a');

    expect(taskRepository.searchByTitle.calls[0].limit).toBe(MAX_RESULTS);
    expect(projectRepository.searchByName.calls[0].limit).toBe(MAX_RESULTS);
  });

  it('US11-1 trims the text before searching and returns the trimmed query', () => {
    const result = service.search(karim, '  home  ');

    expect(result.query).toBe('home');
    expect(taskRepository.searchByTitle.calls[0].text).toBe('home');
  });

  it('US11-1 passes % and _ on unchanged: the repository matches them literally', () => {
    service.search(karim, '100%_done');

    expect(taskRepository.searchByTitle.calls[0].text).toBe('100%_done');
    expect(projectRepository.searchByName.calls[0].text).toBe('100%_done');
  });

  // Equivalence partitioning + boundary values on the search text q.
  // Classes: missing / empty / only spaces (nothing to search) · 1..100 characters after
  // trimming (searched) · over 100 (400) · not text (400). Boundaries: 0, 1, 100, 101.
  describe('search text: equivalence classes and boundary values', () => {
    const EMPTY_RESULT = (query) => ({ query, tasks: [], projects: [] });

    it.each([
      ['missing (undefined)', undefined],
      ['empty string (0 characters)', ''],
      ['only spaces', '   '],
    ])('US11-1 %s → empty groups and no repository call', (_case, text) => {
      expect(service.search(karim, text)).toEqual(EMPTY_RESULT(''));
      expect(taskRepository.searchByTitle.calls).toHaveLength(0);
      expect(projectRepository.searchByName.calls).toHaveLength(0);
    });

    it.each([
      ['1 character (lower boundary)', 'a', 'a'],
      ['100 characters (upper boundary)', 'x'.repeat(100), 'x'.repeat(100)],
      [
        '100 characters plus spaces around them (trimmed first)',
        ` ${'x'.repeat(100)} `,
        'x'.repeat(100),
      ],
      ['% and _ (taken literally, not as wildcards)', '%_', '%_'],
    ])('US11-1 %s → searched', (_case, text, searchedFor) => {
      const result = service.search(karim, text);

      expect(result.query).toBe(searchedFor);
      expect(taskRepository.searchByTitle.calls).toHaveLength(1);
    });

    it.each([
      ['101 characters (just over the limit)', 'x'.repeat(101), 'at most 100 characters'],
      ['two q values (an array)', ['a', 'b'], 'Search text must be text'],
      ['a number', 42, 'Search text must be text'],
    ])('US11-1 %s → ValidationError (400) and no repository call', (_case, text, message) => {
      expect(() => service.search(karim, text)).toThrow(ValidationError);
      expect(() => service.search(karim, text)).toThrow(message);
      expect(taskRepository.searchByTitle.calls).toHaveLength(0);
    });
  });
});
