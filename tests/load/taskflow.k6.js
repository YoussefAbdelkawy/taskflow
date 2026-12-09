// Load testing with k6 (Lab 10). Runs against a server that is already started and seeded:
//   npm run seed && npm start          (in one terminal)
//   npm run test:load                  (smoke: 1 user, checks the script works)
//   npm run test:load -- -e PROFILE=load    (average day: up to 20 users)
//   npm run test:load -- -e PROFILE=stress  (up to 100 users, beyond normal use)
//   npm run test:load -- -e PROFILE=spike   (0 -> 150 users in 10 s, then back down)
// Set BASE_URL to test another server, e.g. the Render deployment.
//
// Each virtual user acts like a team member checking their work: dashboard, unread count,
// my tasks filtered and sorted (FR5), the project board, search (FR11) and the report (FR7).
// The thresholds are the performance NFRs from docs/USER_STORIES.md; k6 exits with an error
// when one is missed.
import http from 'k6/http';
import { check, group, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const PROFILE = __ENV.PROFILE || 'smoke';
const PROJECT_ID = 1; // "Website Relaunch" from the seed
const THINK_TIME_SECONDS = 1;

const PROFILES = {
  smoke: [{ duration: '30s', target: 1 }],
  load: [
    { duration: '30s', target: 20 }, // ramp up
    { duration: '1m', target: 20 }, // stay at a normal day's load
    { duration: '30s', target: 0 }, // ramp down
  ],
  stress: [
    { duration: '30s', target: 50 },
    { duration: '1m', target: 100 },
    { duration: '30s', target: 0 },
  ],
  spike: [
    { duration: '10s', target: 150 },
    { duration: '30s', target: 150 },
    { duration: '10s', target: 0 },
  ],
};

export const options = {
  stages: PROFILES[PROFILE],
  thresholds: {
    http_req_failed: ['rate<0.01'], // under 1% errors
    checks: ['rate>0.99'],
    http_req_duration: ['p(95)<500'], // every request: 95% under half a second
    'http_req_duration{name:search}': ['p(95)<300'], // NFR11: search under 300 ms
    'http_req_duration{name:report}': ['p(95)<1000'], // NFR7: report under 1 s
    'http_req_duration{name:filter}': ['p(95)<500'], // FR5 filter + sort
  },
};

// Runs once: log in as the seeded manager and share the token with every virtual user
export function setup() {
  const response = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ email: 'mona@taskflow.test', password: 'Password123!' }),
    { headers: { 'Content-Type': 'application/json' }, tags: { name: 'login' } },
  );
  check(response, { 'login answers 200': (r) => r.status === 200 });
  return { token: response.json('token') };
}

export default function ({ token }) {
  const get = (path, name) =>
    http.get(`${BASE_URL}/api${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      tags: { name },
    });
  const isOk = (r) => r.status === 200;

  group('dashboard', () => {
    check(get('/dashboard', 'dashboard'), { 'dashboard 200': isOk });
    check(get('/notifications/unread-count', 'unread'), {
      'unread count is a number': (r) => isOk(r) && typeof r.json('count') === 'number',
    });
  });

  group('my tasks', () => {
    check(get('/tasks?status=TO_DO&sort=asc', 'filter'), {
      'filter 200': isOk,
      'filter returns a list': (r) => Array.isArray(r.json()),
    });
  });

  group('project', () => {
    check(get(`/projects/${PROJECT_ID}/tasks`, 'board'), { 'board 200': isOk });
    check(get(`/projects/${PROJECT_ID}/report`, 'report'), { 'report 200': isOk });
  });

  group('search', () => {
    check(get('/search?q=launch', 'search'), { 'search 200': isOk });
  });

  sleep(THINK_TIME_SECONDS);
}
