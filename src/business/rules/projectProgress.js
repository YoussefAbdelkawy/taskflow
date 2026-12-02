// FR10 US10-2: how far a project is, shown as the same bar on the projects list and the
// project overview. A pure function (same input, same output, no side effects; Lab 3).
const PERCENT = 100;

/**
 * @param {{ doneCount: number, taskCount: number }} counts
 * @returns {number} a whole percent from 0 to 100
 * requires: 0 <= doneCount <= taskCount, both whole numbers
 * effects: returns Done ÷ all as a rounded percent; 0 for a project with no tasks
 * modifies: nothing
 */
function progressPercent({ doneCount, taskCount }) {
  if (taskCount === 0) return 0; // an empty project has made no progress (and no division by 0)
  return Math.round((doneCount / taskCount) * PERCENT);
}

module.exports = { progressPercent };
