// Stress test (Lab 10): push PAST the expected traffic, step by step, to find where TaskFlow
// starts to slow down. Thresholds are looser: we want it slower but still correct.
import { BASE_THRESHOLDS, setup as login, userJourney } from './common.js';

export const options = {
  stages: [
    { duration: '30s', target: 20 }, // normal load
    { duration: '30s', target: 50 }, // above normal
    { duration: '30s', target: 100 }, // well above normal
    { duration: '30s', target: 150 }, // near the breaking point
    { duration: '30s', target: 0 }, // recovery: does it come back?
  ],
  thresholds: {
    ...BASE_THRESHOLDS,
    'http_req_duration{name:search}': ['p(95)<1000'],
    'http_req_duration{name:report}': ['p(95)<2000'],
    http_req_duration: ['p(95)<1500'],
  },
};

export const setup = login;
export default userJourney;
