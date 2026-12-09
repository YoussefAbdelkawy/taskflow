// Spike test (Lab 10): a SUDDEN jump in users, e.g. everyone opening TaskFlow at the start of a
// stand-up, then a sudden drop. Checks that nothing fails during the jump.
import { BASE_THRESHOLDS, setup as login, userJourney } from './common.js';

export const options = {
  stages: [
    { duration: '10s', target: 5 }, // quiet
    { duration: '10s', target: 120 }, // sudden spike
    { duration: '30s', target: 120 }, // stay at the peak
    { duration: '10s', target: 5 }, // sudden drop
    { duration: '20s', target: 5 }, // back to quiet: recovered?
    { duration: '5s', target: 0 },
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
