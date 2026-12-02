// FR10 US10-2: the progress rule shared by the projects list and the project overview.
const { progressPercent } = require('../../../src/business/rules/projectProgress');

describe('progressPercent (FR10)', () => {
  // Equivalence partitioning + boundary values: an empty project, nothing done, part done
  // (rounding to the nearest whole percent, .5 rounds up) and everything done
  it.each([
    { label: 'an empty project', doneCount: 0, taskCount: 0, expected: 0 },
    { label: 'nothing done', doneCount: 0, taskCount: 4, expected: 0 },
    { label: 'one of three done (33.3 → 33)', doneCount: 1, taskCount: 3, expected: 33 },
    { label: 'two of three done (66.7 → 67)', doneCount: 2, taskCount: 3, expected: 67 },
    { label: 'one of 200 done (0.5 → 1)', doneCount: 1, taskCount: 200, expected: 1 },
    { label: 'one of 201 done (0.497 → 0)', doneCount: 1, taskCount: 201, expected: 0 },
    { label: 'all done', doneCount: 3, taskCount: 3, expected: 100 },
  ])('US10-2 $label → $expected %', ({ doneCount, taskCount, expected }) => {
    expect(progressPercent({ doneCount, taskCount })).toBe(expected);
  });

  it('US10-2 AC1 the seeded project (4 of 13 done) is 31 %', () => {
    expect(progressPercent({ doneCount: 4, taskCount: 13 })).toBe(31);
  });
});
