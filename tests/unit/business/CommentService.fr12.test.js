// FR12 US12-3: adding a comment publishes COMMENT_ADDED; NotificationService listens for it.
const CommentService = require('../../../src/business/services/CommentService');
const EventPublisher = require('../../../src/business/events/EventPublisher');
const InMemoryRepository = require('../../../src/data-access/repositories/InMemoryRepository');

describe('CommentService FR12', () => {
  const karim = { id: 2, name: 'Karim' };
  let events;
  let service;

  beforeEach(() => {
    events = [];
    const eventPublisher = new EventPublisher();
    eventPublisher.subscribe({ onTaskEvent: (event) => events.push(event) });
    service = new CommentService({
      commentRepository: new InMemoryRepository(),
      taskRepository: new InMemoryRepository([{ projectId: 1, title: 'Design the home page' }]),
      authorizationService: { isMember: () => true },
      eventPublisher,
    });
  });

  it('US12-3 publishes the task, the comment, the author and the time', () => {
    const comment = service.addComment({ taskId: 1, content: 'Looks good', user: karim });

    expect(events).toEqual([
      {
        type: 'COMMENT_ADDED',
        task: { id: 1, projectId: 1, title: 'Design the home page' },
        comment,
        actorId: karim.id,
        occurredAt: comment.createdAt,
      },
    ]);
  });

  it('US12-3 a rejected comment and an edit publish nothing', () => {
    expect(() => service.addComment({ taskId: 1, content: ' ', user: karim })).toThrow();
    const { id } = service.addComment({ taskId: 1, content: 'Looks good', user: karim });
    service.edit({ commentId: id, content: 'Looks great', user: karim });

    expect(events).toHaveLength(1);
  });
});
