/* global ui */
/* exported projectProgress */
// FR10 US10-2 AC3: the progress bar and member avatars, built the same way on the projects list
// (projects.js) and in the project header (projectSettings.js). The numbers come from the
// server (GET /api/projects and GET /api/projects/:id/overview); nothing is computed here.
// Load it after ui.js.
const projectProgress = (() => {
  const MAX_AVATARS = 4;

  /** @returns {HTMLElement} a thin bar with role="progressbar" and the percent as its value */
  function bar(project, className = '') {
    const fill = ui.el('div', { className: 'h-full rounded-full bg-primary' });
    fill.style.width = `${project.progress}%`;
    return ui.el(
      'div',
      {
        className: `h-1.5 overflow-hidden rounded-full bg-muted ${className}`.trim(),
        attrs: {
          role: 'progressbar',
          'aria-valuenow': String(project.progress),
          'aria-valuemin': '0',
          'aria-valuemax': '100',
          'aria-label': `${project.name} progress`,
        },
      },
      fill,
    );
  }

  /** @returns {HTMLElement} up to four avatars and "+n" for the rest */
  function avatars(members) {
    const shown = members.slice(0, MAX_AVATARS);
    const hidden = members.length - shown.length;
    // Declarative: one avatar per shown member
    const faces = shown.map((member) => ui.avatar(member.name));
    const more =
      hidden > 0
        ? ui.el('span', { className: 'pl-1 text-xs text-muted-foreground', text: `+${hidden}` })
        : null;
    const names = members.map((member) => member.name).join(', ');
    return ui.el(
      'span',
      {
        className: 'flex items-center gap-1',
        attrs: { role: 'img', 'aria-label': `Members: ${names}` },
      },
      ...faces,
      more,
    );
  }

  /** "1 open task" / "9 open tasks" */
  const openTasks = (count) => `${count} open ${count === 1 ? 'task' : 'tasks'}`;

  return { bar, avatars, openTasks };
})();
