// Load test (Lab 10): the EXPECTED traffic. 20 users at the same time, e.g. a whole class
// using TaskFlow during a lab. Ramp up, hold, ramp down. Checks the normal-day NFRs.
import { BASE_THRESHOLDS, setup as login, userJourney } from './common.js';

export const options = {
  stages: [
    { duration: '30s', target: 20 }, // ramp up to 20 users
    { duration: '1m', target: 20 }, // hold the expected load
    { duration: '15s', target: 0 }, // ramp down
  ],
  thresholds: {
    ...BASE_THRESHOLDS,
    http_req_duration: ['p(95)<500'], // 95 % of all requests in under 500 ms
  },
};

export const setup = login;
export default userJourney;
