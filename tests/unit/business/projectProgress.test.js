// FR10 US10-2: the progress rule shared by the projects list and the project overview.
const { progressPercent } = require('../../../src/business/rules/projectProgress');

describe('progressPercent (FR10)', () => {
  // Equivalence partitioning + boundary values: an empty project, nothing done, part done
  // (rounding to the nearest whole percent, .5 rounds up) and everything done
  it.each([
    ['an empty project', 0, 0, 0],
    ['nothing done', 0, 4, 0],
    ['one of three done (33.3 → 33)', 1, 3, 33],
    ['two of three done (66.7 → 67)', 2, 3, 67],
    ['one of two hundred done (0.5 → 1)', 1, 200, 1],
    ['one of two hundred and one done (0.497 → 0)', 1, 201, 0],
    ['all done', 3, 3, 100],
  ])('US10-2 %s → %i done of %i = %i %%', (_case, doneCount, taskCount, expected) => {
    expect(progressPercent({ doneCount, taskCount })).toBe(expected);
  });

  it('US10-2 AC1 the seeded project (4 of 13 done) is 31 %', () => {
    expect(progressPercent({ doneCount: 4, taskCount: 13 })).toBe(31);
  });
});
