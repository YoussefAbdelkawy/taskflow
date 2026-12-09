// FR9 (Ali): unit tests for the activity summaries ActivityService writes for task updates.
const ActivityService = require('../../../src/business/services/ActivityService');
const EventNames = require('../../../src/business/events/eventNames');

const USERS = { 1: { id: 1, name: 'Mona' }, 2: { id: 2, name: 'Karim' } };

function createService() {
  const saved = [];
  const service = new ActivityService({
    activityRepository: { create: (entry) => saved.push(entry) },
    taskRepository: {},
    projectRepository: {},
    userRepository: { findById: (id) => USERS[id] },
    authorizationService: {},
  });
  return { service, saved };
}

const previousTask = {
  id: 7,
  projectId: 1,
  title: 'Write the API guide',
  assigneeId: 2,
  priority: 'MEDIUM',
  dueDate: '2030-01-15',
};

const updated = (changes) => ({
  type: EventNames.TASK_UPDATED,
  actorId: 1,
  occurredAt: '2026-12-09T10:00:00.000Z',
  previousTask,
  changes,
  task: { ...previousTask, ...changes },
});

describe('ActivityService task update summaries (FR9)', () => {
  it('US9-1 names the old and new priority when only the priority changed', () => {
    const { service, saved } = createService();

    service.onTaskEvent(updated({ priority: 'HIGH' }));

    expect(saved[0].summary).toBe(
      'Changed the priority of “Write the API guide” from Medium to High',
    );
  });

  it('US9-1 names the old and new due date when only the due date changed', () => {
    const { service, saved } = createService();

    service.onTaskEvent(updated({ dueDate: '2030-02-01' }));

    expect(saved[0].summary).toBe(
      'Moved the due date of “Write the API guide” from 2030-01-15 to 2030-02-01',
    );
  });

  it('US9-1 keeps the general summary when the priority is sent unchanged', () => {
    const { service, saved } = createService();

    service.onTaskEvent(updated({ priority: 'MEDIUM' }));

    expect(saved[0].summary).toBe('Updated “Write the API guide”');
  });

  it('US9-1 keeps the general summary when several fields changed at once', () => {
    const { service, saved } = createService();

    service.onTaskEvent(updated({ priority: 'HIGH', dueDate: '2030-02-01' }));

    expect(saved[0].summary).toBe('Updated “Write the API guide”');
  });

  it('US9-1 still describes a reassignment with both names', () => {
    const { service, saved } = createService();

    service.onTaskEvent(updated({ assigneeId: 1 }));

    expect(saved[0]).toMatchObject({
      actorName: 'Mona',
      summary: 'Reassigned “Write the API guide” from Karim to Mona',
    });
  });
});
