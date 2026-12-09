// Shared parts of the k6 performance tests (Lab 10): log in once, then every virtual user (VU)
// repeats the same journey a real team member makes. Run against a seeded server, e.g.
//   npm run test:load            (needs the server from `npm start`, or BASE_URL=...)
// Each request is tagged with a name so thresholds can be set per endpoint (NFR7, NFR11).
import http from 'k6/http';
import { check, group, sleep } from 'k6';

export const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const PASSWORD = 'Password123!';
const MANAGER = 'mona@taskflow.test'; // manager of project 1, "Website Relaunch"
const MEMBER = 'karim@taskflow.test';
const PROJECT_ID = 1;
const THINK_TIME_SECONDS = 1;

// Pass/fail rules shared by every test type. A broken threshold makes k6 exit with an error.
export const BASE_THRESHOLDS = {
  http_req_failed: ['rate<0.01'], // under 1 % of requests may fail
  checks: ['rate>0.99'], // over 99 % of checks must pass
  'http_req_duration{name:search}': ['p(95)<300'], // NFR11: search answers in under 300 ms
  'http_req_duration{name:report}': ['p(95)<1000'], // NFR7: a report is built in under 1 s
};

function login(email) {
  const response = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { name: 'login' } },
  );
  check(response, { 'login returns 200': (r) => r.status === 200 });
  return response.json('token');
}

// Runs once before the test: one session per role, shared by all VUs
export function setup() {
  const health = http.get(`${BASE_URL}/api/health`);
  if (health.status !== 200) {
    throw new Error(`TaskFlow is not running at ${BASE_URL} (start it with npm start)`);
  }
  return { managerToken: login(MANAGER), memberToken: login(MEMBER) };
}

function get(path, token, name) {
  return http.get(`${BASE_URL}/api${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    tags: { name },
  });
}

const isOk = (r) => r.status === 200;

// One iteration = one user opening the app: dashboard, My tasks, a search, the project board,
// and (for the manager) the report. Half the VUs act as the manager, half as a member.
export function userJourney({ managerToken, memberToken }) {
  const isManager = __VU % 2 === 0;
  const token = isManager ? managerToken : memberToken;

  group('dashboard and my tasks', () => {
    check(get('/dashboard', token, 'dashboard'), { 'dashboard is 200': isOk });
    check(get('/tasks?page=1&pageSize=20', token, 'my-tasks'), { 'my tasks is 200': isOk });
    check(get('/notifications/unread-count', token, 'unread-count'), {
      'unread count is 200': isOk,
    });
  });

  group('search (FR11)', () => {
    const response = get('/search?q=the', token, 'search');
    check(response, {
      'search is 200': isOk,
      'search finds tasks': (r) => r.json('tasks').length > 0,
    });
  });

  group('project board', () => {
    check(get(`/projects/${PROJECT_ID}`, token, 'project'), { 'project is 200': isOk });
    check(get(`/projects/${PROJECT_ID}/tasks`, token, 'project-tasks'), {
      'project tasks is 200': isOk,
    });
  });

  if (isManager) {
    group('report (FR7)', () => {
      check(get(`/projects/${PROJECT_ID}/report`, token, 'report'), { 'report is 200': isOk });
    });
  }

  sleep(THINK_TIME_SECONDS); // a real user pauses between pages
}
