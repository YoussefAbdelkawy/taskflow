// FR11 (US11-1, NFR11): the two search queries behind the SearchService facade,
// TaskRepository.searchByTitle and ProjectRepository.searchByName, against a real SQLite
// database in memory. They decide what "accessible" means (AC1: projects I belong to) and
// how LIKE treats the text (case-insensitive, % and _ taken literally).
const { createRepositories, userData, projectData, taskData } = require('./helpers');

describe('FR11 search queries (TaskRepository.searchByTitle, ProjectRepository.searchByName)', () => {
  let projects;
  let tasks;
  let karim;
  let hany;
  let website;
  let secret;

  const searchTasks = (user, text, limit = 8) =>
    tasks.searchByTitle({ userId: user.id, text, limit });
  const searchProjects = (user, text, limit = 8) =>
    projects.searchByName({ userId: user.id, text, limit });
  const titles = (rows) => rows.map((row) => row.title);
  const addTask = (title, projectId = website.id, overrides = {}) =>
    tasks.create(taskData({ projectId, title, ...overrides }));

  beforeEach(() => {
    let users;
    ({ users, projects, tasks } = createRepositories());
    karim = users.create({ ...userData('karim@taskflow.test'), name: 'Karim' });
    const mona = users.create({ ...userData('mona@taskflow.test'), name: 'Mona' });
    hany = users.create({ ...userData('hany@taskflow.test'), name: 'Hany' }); // in no project
    website = projects.create(projectData()); // "Website": Karim and Mona
    secret = projects.create({ ...projectData(), name: 'Secret website' }); // Mona only
    projects.addMember({ projectId: website.id, userId: karim.id, role: 'MEMBER' });
    projects.addMember({ projectId: website.id, userId: mona.id, role: 'MANAGER' });
    projects.addMember({ projectId: secret.id, userId: mona.id, role: 'MANAGER' });
  });

  describe('TaskRepository.searchByTitle', () => {
    it('US11-1 returns each match with its id, title, status, project id and project name', () => {
      const task = addTask('Design the home page', website.id, { status: 'IN_PROGRESS' });

      expect(searchTasks(karim, 'home')).toEqual([
        {
          id: task.id,
          title: 'Design the home page',
          status: 'IN_PROGRESS',
          projectId: website.id,
          projectName: 'Website',
        },
      ]);
    });

    it('US11-1 AC1 finds tasks of projects I belong to, whoever they are assigned to', () => {
      addTask('Home page copy', website.id, { assigneeId: null });

      expect(titles(searchTasks(karim, 'home'))).toEqual(['Home page copy']);
    });

    it('US11-1 AC1 never returns tasks of a project I do not belong to', () => {
      addTask('Home page (secret)', secret.id);

      expect(searchTasks(karim, 'home')).toEqual([]);
      expect(searchTasks(hany, 'home')).toEqual([]);
    });

    it('US11-2 AC1 matches anywhere in the title, ignoring upper and lower case', () => {
      addTask('Design the HOME page');
      addTask('Homepage photos');
      addTask('Write the API guide');

      expect(titles(searchTasks(karim, 'hOmE')).sort()).toEqual([
        'Design the HOME page',
        'Homepage photos',
      ]);
    });

    // % and _ are LIKE wildcards in SQL; typed into the search box they must mean themselves
    it.each([
      ['%', '100% done', ['100% done']],
      ['_', 'snake_case names', ['snake_case names']],
      ['\\', 'C:\\temp cleanup', ['C:\\temp cleanup']],
    ])('US11-1 "%s" is matched literally, not as a wildcard', (text, matching, expected) => {
      addTask(matching);
      addTask('Plain title without the character');

      expect(titles(searchTasks(karim, text))).toEqual(expected);
    });

    it('US11-1 AC2 returns at most `limit` tasks, earliest due date first', () => {
      addTask('Report 3', website.id, { dueDate: '2026-12-03' });
      addTask('Report 1', website.id, { dueDate: '2026-12-01' });
      addTask('Report 2', website.id, { dueDate: '2026-12-02' });

      expect(titles(searchTasks(karim, 'report', 2))).toEqual(['Report 1', 'Report 2']);
    });
  });

  describe('TaskRepository.findTasks with titleContains (US11-2)', () => {
    const findMine = (filter) =>
      titles(tasks.findTasks({ assigneeId: karim.id, ...filter })).sort();

    beforeEach(() => {
      addTask('Design the HOME page', website.id, { assigneeId: karim.id, priority: 'HIGH' });
      addTask('Homepage photos', website.id, { assigneeId: karim.id, priority: 'LOW' });
      addTask('100% done checklist', website.id, { assigneeId: karim.id });
      addTask('Home page (not mine)', website.id, { assigneeId: null });
    });

    it('US11-2 AC1 keeps only my tasks whose title contains the text, ignoring case', () => {
      expect(findMine({ titleContains: 'hOmE' })).toEqual([
        'Design the HOME page',
        'Homepage photos',
      ]);
    });

    it('US11-2 combines the title with the FR5 filters', () => {
      expect(findMine({ titleContains: 'home', priority: 'HIGH' })).toEqual([
        'Design the HOME page',
      ]);
    });

    it('US11-2 "%" in the text is matched literally', () => {
      expect(findMine({ titleContains: '%' })).toEqual(['100% done checklist']);
    });

    it('US11-2 without titleContains behaves exactly as before (FR5)', () => {
      expect(findMine({})).toHaveLength(3);
    });
  });

  describe('ProjectRepository.searchByName', () => {
    it('US11-1 returns matching projects with id and name, ignoring case', () => {
      expect(searchProjects(karim, 'WEB')).toEqual([{ id: website.id, name: 'Website' }]);
    });

    it('US11-1 AC1 never returns a project I do not belong to', () => {
      expect(searchProjects(karim, 'secret')).toEqual([]);
      expect(searchProjects(hany, 'web')).toEqual([]);
    });

    it('US11-1 "%" and "_" are matched literally', () => {
      projects.update(website.id, { name: 'Q4_100% plan' });

      expect(searchProjects(karim, '_100%')).toEqual([{ id: website.id, name: 'Q4_100% plan' }]);
      expect(searchProjects(karim, '%')).toHaveLength(1);
      expect(searchProjects(karim, '_x')).toEqual([]);
    });

    it('US11-1 AC2 returns at most `limit` projects, in name order', () => {
      for (const name of ['Web C', 'Web A', 'Web B']) {
        const project = projects.create({ ...projectData(), name });
        projects.addMember({ projectId: project.id, userId: karim.id, role: 'MEMBER' });
      }

      expect(searchProjects(karim, 'web ', 2).map((project) => project.name)).toEqual([
        'Web A',
        'Web B',
      ]);
    });
  });
});
