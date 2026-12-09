// Soak (endurance) test (Lab 10): the expected load for a LONG time, to catch slow leaks such
// as memory growth or responses that get slower and slower. 30 minutes by default; for a quick
// try run: k6 run -e SOAK_MINUTES=2 tests/load/soak.js
import { BASE_THRESHOLDS, setup as login, userJourney } from './common.js';

const SOAK_MINUTES = Number(__ENV.SOAK_MINUTES || 30);

export const options = {
  stages: [
    { duration: '1m', target: 15 }, // ramp up
    { duration: `${SOAK_MINUTES}m`, target: 15 }, // hold for a long time
    { duration: '1m', target: 0 }, // ramp down
  ],
  thresholds: {
    ...BASE_THRESHOLDS,
    http_req_duration: ['p(95)<500'], // must stay as fast at the end as at the start
  },
};

export const setup = login;
export default userJourney;
