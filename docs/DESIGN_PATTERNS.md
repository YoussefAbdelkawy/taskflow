# Design patterns

One section per pattern: the problem, the pattern, where it is in the code, why it beats the obvious alternative, and how to extend it. Milestone 3 asks for at least two patterns, implemented and justified; each member explains the pattern of their own FR in the discussion.

| Pattern                               | FR            | Owner                | Where                                                        |
| ------------------------------------- | ------------- | -------------------- | ------------------------------------------------------------ |
| Repository                            | all           | team (Fady explains) | `src/data-access/repositories/`                              |
| Dependency injection                  | all           | team                 | `src/container.js`                                           |
| Observer                              | FR1, FR2, FR3 | team                 | `src/business/events/EventPublisher.js`                      |
| Strategy (recurrence)                 | FR2           | Youssef              | `src/business/rules/recurrence/`                             |
| Builder (reports)                     | FR7           | Youssef              | `src/business/reports/ReportBuilder.js`                      |
| Strategy (export formats)             | FR7           | Youssef              | `src/business/reports/exporters/`                            |
| Command                               | FR8           | Nazmy                | `public/js/board/commands.js`                                |
| Observer subscriber `ActivityService` | FR9           | Ali                  | `src/business/services/ActivityService.js`                   |
| Repository + Dependency injection     | FR10          | Fady                 | `ProjectRepository`, `CommentRepository`, `src/container.js` |
| Facade                                | FR11          | Mostafa              | `src/business/services/SearchService.js`                     |
| Factory Method                        | FR12          | Tony                 | `src/business/notifications/`                                |

---

## Repository

- **Problem:** services must apply rules without knowing SQL, and unit tests must run without a database.
- **Pattern:** every table has a repository with the same five methods (`findById`, `findAll`, `create`, `update`, `delete`) from `BaseRepository`, plus its own queries.
- **Where:** `src/data-access/repositories/BaseRepository.js` (the contract), `TaskRepository.js`, `ProjectRepository.js`, …; `InMemoryRepository.js` for unit tests. FR7's `ReportRepository.js` is read-only, so it keeps only the query methods.
- **Why not SQL in the services:** a service would then depend on SQLite, every unit test would need a database, and the layer rule (`npm run lint`) would fail.
- **Extend:** a new table = one repository class, registered in `src/container.js`.

## Dependency injection

- **Problem:** objects need each other (a service needs repositories), but creating them inside each class couples everything together.
- **Pattern:** one composition root builds every object bottom-up and passes it through constructors.
- **Where:** `src/container.js`. Tests build services with in-memory fakes, e.g. `tests/unit/business/ReportService.test.js` passes a fake `reportRepository` and a fixed `clock`.
- **Why not `new TaskRepository()` inside a service:** the service could not be tested alone, and swapping the database would touch every service.
- **Extend:** add the new object to `createContainer` and pass it to whoever needs it.

## Observer

- **Problem:** when a task is assigned or completed, several features react (next recurring copy, notifications), but `TaskService` should not call each of them.
- **Pattern:** `TaskService` publishes events to `EventPublisher` (the subject); `RecurrenceService` and `NotificationService` subscribe as observers.
- **Where:** `src/business/events/EventPublisher.js`, `TaskObserver.js` (the interface); subscriptions in `src/container.js:123`.
- **Why not direct calls:** every new reaction would change `TaskService` (breaks open/closed), and one failing reaction could stop the task update. `EventPublisher.publish` isolates observers.
- **Extend:** write a class with `onTaskEvent(event)` and subscribe it in `container.js`. Ali's `ActivityService` (FR9) is the next one.

## Strategy: recurrence (FR2)

- **Problem:** daily, weekly and monthly tasks move their due date differently (months have different lengths).
- **Pattern:** `RecurrenceStrategy` declares `nextDueDate(dueDate)`; `DailyRecurrence`, `WeeklyRecurrence`, `MonthlyRecurrence` implement it; `strategyFor(frequency)` picks one from a lookup table.
- **Where:** `src/business/rules/recurrence/`, used by `RecurrenceService.generateNext` and `getRecurrence` (the next due date under the Repeats select).
- **Why not `if (frequency === 'DAILY') … else if …`:** the chain would sit in every method that needs a date, and each new frequency would edit all of them.
- **Extend:** "yearly" = one class and one line in `STRATEGIES`.

## Builder: project report (FR7)

- **Problem:** a report has a fixed core (project, date range) and several sections built from different queries (status breakdown, completion trend, workload, overdue). Some reports may skip sections, and the summary (total, completion rate, overdue count) must be derived from the sections after they exist.
- **Pattern:** `ReportBuilder` collects one section per `with…()` call and returns a deeply frozen report from `build()`.
- **Where:** `src/business/reports/ReportBuilder.js:26`; used in `ReportService.getProjectReport` (`src/business/services/ReportService.js:72`):

  ```js
  new ReportBuilder({ project, range })
    .withStatusBreakdown(rows)
    .withCompletionTrend(rows)
    .withWorkload(rows)
    .withOverdue(rows, today)
    .build();
  ```

- **Why not a constructor with eight arguments or one big function:** positional arguments are easy to swap by mistake, optional sections would need `null` placeholders and `if` checks, and the summary logic would be mixed with the queries. Each `with…()` step is small and unit-tested on its own (`tests/unit/business/reports/ReportBuilder.test.js`), sections left out stay empty, and the frozen result cannot be changed by the controller.
- **Extend:** a "by priority" section is one `withPriorityBreakdown(rows)` method and one repository query.

## Strategy: export formats (FR7)

- **Problem:** the same report is exported as CSV today and maybe JSON, PDF or Excel later; each format has its own content type, extension and encoding rules (CSV escaping per RFC 4180).
- **Pattern:** `ReportExporter` declares `export(report)`, `contentType` and `extension`; `CsvExporter` and `JsonExporter` implement it; `exporterFor(format)` picks one from a lookup table.
- **Where:** `src/business/reports/exporters/`; used by `ReportService.exportProjectReport`.
- **Why not a `switch (format)` in the service:** the service would grow with each format and mix escaping rules with access checks.
- **Extend:** a new format = one exporter class + one line in `EXPORTERS`; nothing else changes.

## Command (FR8, Nazmy)

- **Problem:** a card on the Kanban board can be moved three ways: drag-and-drop, the keyboard (NFR8: Space, ←/→, Space) and the toast's "Undo" (US8-1 AC3). Each move must show at once (optimistic update), save `PATCH /api/tasks/:id/status`, snap back with a toast when the server refuses (403, or 409 "Task is blocked", US8-1 AC2), and be undoable afterwards.
- **Pattern:** each move is an object that can do and undo itself. `MoveTaskCommand` stores `{ taskId, from, to }` and has `execute()` and `undo()`, which share one private `#moveTo(status, fallback)`: move the card, save, put it back and rethrow on failure. `CommandHistory` is the invoker: `run(command)` remembers a move only after the server accepted it, and `undo()` reverses the last one (it stays remembered if the undo itself fails, so Undo can be pressed again).
- **Where:** `public/js/board/commands.js` (the commands, no DOM); used by `public/js/board/board.js`, where drag (`drop` event), the keyboard (`drop()` after Space) and the toast's Undo all end in `history.run(new MoveTaskCommand(…))` or `history.undo()`. The board gives the command a `view` with `moveCard(taskId, status)` and the shared `api`.
- **Why not call the API in each handler:** drag, keyboard and Undo would each carry their own copy of "move, save, roll back, report", and the copies would drift (one forgets the snap-back, another the toast). Undo would also need to remember what changed by hand. With commands there is one tested path: `tests/unit/public/commands.test.js` checks execute, the 409 snap-back, undo, a failed undo and the history order with a fake api and a fake view, without a browser.
- **Extend:** a new kind of board action (for example "assign to me" or moving a card to another project) is one new class with `execute()` and `undo()`; `CommandHistory`, the toast's Undo and the keyboard handling work with it unchanged.

## Observer subscriber `ActivityService` (FR9, Ali)

- **Problem:** members need a durable record of project and task changes, but task and dependency actions must still succeed if activity storage is unavailable (NFR9).
- **Pattern:** `ActivityService` observes task and dependency events through `EventPublisher`, formats them into activity entries, and stores them through `TaskActivityRepository`. Observer failures are logged and isolated by `EventPublisher`.
- **Where:** `src/business/services/ActivityService.js`, `src/data-access/repositories/TaskActivityRepository.js`, and the subscriptions in `src/container.js`. `GET /api/projects/:id/activity` and `GET /api/tasks/:id/activity` return member-only pages of 20 newest entries; task deletion preserves its project-feed entry with a null task reference.
- **Why not write activity inside each service:** that would make activity storage part of the task/dependency transaction and could prevent the requested change when an observer write fails.
- **Extend:** add a supported event and its summary formatter to `ActivityService`; keep writes on the observer path so the originating action stays independent.

## Repository + Dependency injection (FR10, Fady)

- **Problem:** FR10 adds rules that sit right next to data: "only a manager may rename the project or remove a member", "the last manager cannot be removed" (409), "a removed member's open tasks are unassigned in the same transaction" (NFR10), "progress = Done ÷ all, 0 % for an empty project" and "only the author may edit or delete a comment". If the services ran SQL themselves, every one of those rules would need a real database to test, and the decision tables (actor role × target role × last manager; who edits × comment exists) would be slow, hard to set up and easy to get wrong.
- **Pattern:** a **Repository** hides how data is stored behind methods named after what the service needs, and **dependency injection** hands each service its repositories through the constructor instead of letting it build them.
  - `ProjectService` asks `ProjectRepository` questions in plain words: `findMemberRole`, `countManagers`, `findTaskCounts`, `findMemberSummaries`, and for a removal `runInTransaction(() => { unassignOpenTasks(…); removeMember(…); })`. It never sees a `SELECT` or a `BEGIN`.
  - `CommentService.edit` / `delete` use `CommentRepository.findById`, `update` and `delete`, which follow the `BaseRepository` contract.
  - The service keeps the rules: the order of the checks (404 → 403 → 400 → 404 → 409), the length limits, and the progress formula (`src/business/rules/projectProgress.js`, a pure function). The repository only stores, counts and loads.
- **Where:**
  - `src/data-access/repositories/ProjectRepository.js` — `removeMember`, `countManagers`, `unassignOpenTasks`, `runInTransaction` (BEGIN / COMMIT, ROLLBACK and rethrow on error), `findTaskCounts`, `findMemberSummaries`.
  - `src/data-access/repositories/CommentRepository.js` — `findById`, `update` (content + `edited_at`), `delete`.
  - `src/business/services/ProjectService.js` — `updateProject`, `removeMember`, `getOverview`, `listMyProjects`; `src/business/services/CommentService.js` — `edit`, `delete`.
  - `src/container.js` — the one place that builds `new ProjectRepository(db)` and passes it to `new ProjectService({ projectRepository, … })` and to `AuthorizationService`. Every repository shares one connection, which is why a transaction opened by `ProjectRepository` also covers the task update.
  - Swapping in fakes: `tests/unit/helpers/inMemoryProjectRepositoryWithTasks.js` implements the same methods over arrays. `tests/unit/business/ProjectService.fr10.test.js` and `CommentService.fr10.test.js` build the services with it, `InMemoryRepository` and the real `AuthorizationService`, so the 10-row removal decision table runs in milliseconds without SQLite. The SQL versions are proven separately in `tests/integration/repositories/ProjectRepository.fr10.test.js` (including a rollback test) and end to end in `tests/integration/projectManagement.test.js`.
- **Why it beats the alternative:** with SQL inside the service, `ProjectService` would depend on SQLite, the ESLint layer rule would fail, every unit test would need a database, and the rollback could only be tested by breaking the real database. With `new ProjectRepository()` inside the service (no injection), the tests could not hand it the in-memory version at all. Here the same service code runs against SQLite in production and against arrays in the unit tests; the atomicity is tested once, at the repository, by making the second write throw and checking the first was undone.
- **Extend:** a new project rule (for example "archive a project") is one service method plus, if it needs new data, one repository method and its in-memory twin; `container.js` already passes the repository in. Moving to another database means writing a new `ProjectRepository` with the same method names and changing one line in `container.js`; no service or test of the rules changes.

## Facade (FR11, Mostafa)

- **Problem:** the command palette (Ctrl/Cmd K, US11-1) needs "my tasks and projects whose title contains this text". Answering that takes two repositories (tasks and projects), a membership rule (only projects I belong to, AC1), a length rule on the text (1–100 characters after trimming), a limit (8 per group, AC2), and LIKE escaping so that `%` and `_` mean themselves. If the controller or the page did all of that, every caller would have to know about both repositories, and the rules would be copied wherever search is used.
- **Pattern:** a **Facade** gives a complicated subsystem one simple entry point. `SearchService.search(user, text)` is that entry point: it checks the text, asks `TaskRepository.searchByTitle` and `ProjectRepository.searchByName` with the logged-in user's id and the limit, and returns one shape, `{ query, tasks, projects }`.
- **Where:**
  - `src/business/services/SearchService.js`: the facade (one public method).
  - `src/business/rules/searchText.js`: the search text rule, shared with `TaskService.getTasks` so the palette and the My tasks search box accept exactly the same text.
  - `src/data-access/repositories/TaskRepository.js` (`searchByTitle`), `ProjectRepository.js` (`searchByName`) and `sqlHelpers.js` (`likePattern`): the subsystem. The membership check is a `JOIN project_members` in the SQL, so an item you cannot access is never even loaded.
  - `src/presentation/controllers/SearchController.js`: one line, `searchService.search(req.user, req.query.q)`. It never learns that two repositories exist.
  - `src/container.js`: builds `SearchService` with both repositories; `public/js/palette.js` calls the one endpoint, `GET /api/search?q=`.
  - Tests: `tests/unit/business/SearchService.test.js` replaces both repositories with recording fakes and checks what the facade asks them (user id from the login, limit 8, trimmed text) and which text it refuses (equivalence partitioning + boundary values: missing, empty, spaces, 1, 100, 101 characters, not text). The SQL behind it is tested in `tests/integration/repositories/search.fr11.test.js`, the endpoint in `tests/integration/search.test.js`, and NFR11 (under 300 ms over 500 tasks) in `tests/integration/searchPerformance.test.js`.
- **Why it beats the alternative:** without the facade, `SearchController` would need both repositories, which breaks the layer rule (ESLint fails when a controller `require`s the data layer), or `TaskService` and `ProjectService` would each grow half of a search and the controller would have to merge them. Either way the 8-item limit, the trimming and the access rule would live in more than one place. With the facade the controller and the page see one method and one JSON shape, the unit tests replace the whole subsystem with two small fakes, and changing how search works (for example SQLite full-text search) touches only the facade and the repositories.
- **Extend:** a new group in the palette (for example comments) is one repository method with the same `{ userId, text, limit }` criteria, one constructor argument and one more line in `search`. The controller, the route and the page's request stay the same; only `palette.js` gets a new group label.

## Factory Method (FR12, Tony)

- **Problem:** there are four kinds of notification (Assigned, Due soon, Overdue, Comment on my task), each with its own text, and some are sent once per task while others are sent every time. In Milestone 2 `NotificationService` built every message itself, so each new type made the service longer and mixed wording with the rules about who is notified.
- **Pattern:** `NotificationCreator` is the abstract creator. Its `create(data)` builds the notification the same way for every type and calls one step that subclasses must supply: `buildMessage(data)`, the **factory method**. `AssignedCreator`, `DueSoonCreator`, `OverdueCreator` and `CommentCreator` each implement it. `NotificationFactory.create(type, data)` finds the right creator in a lookup table.
- **Where:**
  - `src/business/notifications/NotificationCreator.js`, `NotificationFactory.js` and `creators/`.
  - `src/business/services/NotificationService.js`: its private `#notify(type, data)` is the only place that creates notifications. It checks the user's preferences, then `isOncePerTask`, then asks the factory. It contains no message text.
  - `src/container.js`: builds one factory and passes it to `NotificationService` and `NotificationPreferenceService`.
  - Tests: `tests/unit/business/notifications/NotificationFactory.test.js`.
- **Why it beats the alternative:** a `switch (type)` in the service would need a new `case` for the text, another for "once or every time" and another for the Settings label. With creators, everything about one type is in one small class that is tested without a database. Forgetting `buildMessage` or using a type without a creator throws an error instead of sending an empty message.
- **Extend (NFR12):** a new type is one creator class (listed in `CREATORS`), one `NotificationType` value and one value in the `CHECK` in `schema.sql`. The Settings page shows its switch by itself, because the list comes from the factory, and `connection.js` upgrades existing database files. Something must still send it: the event or schedule that calls `#notify`.
