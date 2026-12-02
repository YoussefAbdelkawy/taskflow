// FR11 US11-2: My tasks as a searchable, paginated list. TaskService with the in-memory task
// repository (no SQLite); the SQL version of the title filter is in
// tests/integration/repositories/search.fr11.test.js.
const TaskService = require('../../../src/business/services/TaskService');
const { ValidationError } = require('../../../src/business/errors/AppError');
const { InMemoryTaskRepository } = require('../helpers/inMemoryRepositories');

const karim = { id: 2 };
const omar = { id: 3 };

describe('TaskService FR11 (search and pages of my tasks)', () => {
  let taskRepository;
  let service;

  const addTask = (title, fields = {}) =>
    taskRepository.create({
      projectId: 1,
      assigneeId: karim.id,
      title,
      status: 'TO_DO',
      priority: 'MEDIUM',
      dueDate: '2026-12-01',
      ...fields,
    });
  const titles = (tasks) => tasks.map((task) => task.title);

  beforeEach(() => {
    taskRepository = new InMemoryTaskRepository();
    service = new TaskService({ taskRepository });
  });

  describe('getTasks with q (US11-2 AC1)', () => {
    beforeEach(() => {
      addTask('Design the HOME page', { dueDate: '2026-12-02' });
      addTask('Homepage photos', { dueDate: '2026-12-01' });
      addTask('Write the API guide');
      addTask('Home page for Omar', { assigneeId: omar.id });
    });

    it('US11-2 AC1 finds my tasks whose title contains q, whatever the case', () => {
      expect(titles(service.getTasks({ q: 'hOmE' }, 'asc', karim))).toEqual([
        'Homepage photos',
        'Design the HOME page',
      ]);
    });

    it('US11-2 AC1 q is trimmed, and an empty or blank q means no search', () => {
      expect(titles(service.getTasks({ q: '  guide ' }, 'asc', karim))).toEqual([
        'Write the API guide',
      ]);
      expect(service.getTasks({ q: '' }, 'asc', karim)).toHaveLength(3);
      expect(service.getTasks({ q: '   ' }, 'asc', karim)).toHaveLength(3);
    });

    it("US11-2 never searches another user's tasks", () => {
      expect(titles(service.getTasks({ q: 'omar' }, 'asc', karim))).toEqual([]);
    });

    it('US11-2 q over 100 characters → ValidationError (400), like the palette', () => {
      expect(() => service.getTasks({ q: 'x'.repeat(101) }, 'asc', karim)).toThrow(ValidationError);
    });
  });

  // Decision table: which of the three filters (q, priority, status) are given.
  // Every combination of "given / not given" (2 × 2 × 2 = 8 rules) and the tasks it keeps.
  describe('decision table: filter combinations (US11-2, US5-1)', () => {
    beforeEach(() => {
      addTask('Report high todo', { priority: 'HIGH', status: 'TO_DO', dueDate: '2026-12-01' });
      addTask('Report high done', { priority: 'HIGH', status: 'DONE', dueDate: '2026-12-02' });
      addTask('Report low todo', { priority: 'LOW', status: 'TO_DO', dueDate: '2026-12-03' });
      addTask('Design high todo', { priority: 'HIGH', status: 'TO_DO', dueDate: '2026-12-04' });
      addTask('Design low done', { priority: 'LOW', status: 'DONE', dueDate: '2026-12-05' });
    });

    // Each rule: which filters are given → the titles kept (earliest due date first)
    it.each([
      {
        filter: {},
        expected: [
          'Report high todo',
          'Report high done',
          'Report low todo',
          'Design high todo',
          'Design low done',
        ],
      },
      { filter: { status: 'DONE' }, expected: ['Report high done', 'Design low done'] },
      {
        filter: { priority: 'HIGH' },
        expected: ['Report high todo', 'Report high done', 'Design high todo'],
      },
      {
        filter: { priority: 'HIGH', status: 'TO_DO' },
        expected: ['Report high todo', 'Design high todo'],
      },
      {
        filter: { q: 'report' },
        expected: ['Report high todo', 'Report high done', 'Report low todo'],
      },
      {
        filter: { q: 'report', status: 'TO_DO' },
        expected: ['Report high todo', 'Report low todo'],
      },
      {
        filter: { q: 'report', priority: 'HIGH' },
        expected: ['Report high todo', 'Report high done'],
      },
      { filter: { q: 'report', priority: 'HIGH', status: 'DONE' }, expected: ['Report high done'] },
    ])('US11-2 given $filter', ({ filter, expected }) => {
      expect(titles(service.getTasks(filter, 'asc', karim))).toEqual(expected);
    });
  });

  describe('getTaskPage (US11-2 AC2)', () => {
    const TASK_COUNT = 25;

    beforeEach(() => {
      // Due dates 1..25 December, added in reverse so the sort has work to do
      for (let day = TASK_COUNT; day >= 1; day -= 1) {
        addTask(`Task ${day}`, { dueDate: `2026-12-${String(day).padStart(2, '0')}` });
      }
    });

    it('US11-2 AC2 returns the first 20 of my tasks and the total', () => {
      const result = service.getTaskPage({}, karim);

      expect(result.tasks).toHaveLength(20);
      expect(result.total).toBe(TASK_COUNT);
      expect(result.page).toBe(1);
      expect(result.pageSize).toBe(20);
      expect(result.tasks[0].title).toBe('Task 1');
    });

    it('US11-2 AC2 sorts first, then cuts the page: page 2 continues the order', () => {
      const result = service.getTaskPage({ page: 2 }, karim);

      expect(titles(result.tasks)).toEqual(['Task 21', 'Task 22', 'Task 23', 'Task 24', 'Task 25']);
    });

    it('US11-2 AC3 applies search, sort and page together', () => {
      const result = service.getTaskPage(
        { q: 'task 2', sort: 'desc', page: 2, pageSize: 3 },
        karim,
      );

      // "task 2" matches Task 2 and Task 20..25 (7 tasks); latest first: 25 24 23 | 22 21 20 | 2
      expect(result.total).toBe(7);
      expect(titles(result.tasks)).toEqual(['Task 22', 'Task 21', 'Task 20']);
    });

    it('US11-2 a page past the end is empty but still reports the total', () => {
      expect(service.getTaskPage({ page: 3 }, karim)).toEqual({
        tasks: [],
        total: TASK_COUNT,
        page: 3,
        pageSize: 20,
      });
    });

    it.each([
      ['page 0', { page: 0 }],
      ['pageSize 101', { pageSize: 101 }],
      ['an unknown sort', { sort: 'sideways' }],
      ['an unknown priority', { priority: 'URGENT' }],
    ])('US11-2 %s → ValidationError (400)', (_case, query) => {
      expect(() => service.getTaskPage(query, karim)).toThrow(ValidationError);
    });
  });
});
