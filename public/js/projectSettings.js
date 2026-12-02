/* global api, layout, ui, projectProgress */
// FR10 on project.html?id=…: the project summary under the title (description, members,
// progress, open tasks; US10-2) and the Settings tab (rename and describe the project, the
// members table with roles, add and remove members; US10-1). The Board, List and Activity tabs
// belong to project.js and FR9. The server checks every permission; hiding the forms from
// members is only for convenience.
(() => {
  const projectId = encodeURIComponent(new URLSearchParams(location.search).get('id'));
  const projectName = document.getElementById('project-name');
  const summary = document.getElementById('project-summary');
  const readOnlyNote = document.getElementById('settings-readonly');
  const details = document.getElementById('settings-details');
  const detailsForm = document.getElementById('project-settings-form');
  const detailsMessage = document.getElementById('settings-message');
  const membersTable = document.getElementById('members-table');
  const addForm = document.getElementById('add-member-form');
  const addMessage = document.getElementById('add-member-message');
  const ROLE_LABEL = Object.freeze({ MANAGER: 'Manager', MEMBER: 'Member' });
  const SKELETON_ROWS = 3;
  const FORBIDDEN = 403;
  const NOT_FOUND = 404;
  const PAGE_ERRORS = Object.freeze([FORBIDDEN, NOT_FOUND]); // project.js shows these for the page

  let user = null;
  let isManager = false;

  function showSummary(project) {
    summary.removeAttribute('aria-busy');
    summary.replaceChildren(
      project.description
        ? ui.el('p', { className: 'max-w-prose text-muted-foreground', text: project.description })
        : null,
      ui.el(
        'div',
        { className: 'flex flex-wrap items-center gap-x-4 gap-y-2' },
        projectProgress.avatars(project.members),
        ui.el(
          'span',
          { className: 'flex items-center gap-2 text-xs text-muted-foreground' },
          projectProgress.bar(project, 'w-32'),
          ui.el('span', { className: 'tabular-nums', text: `${project.progress}% done` }),
        ),
        ui.el('span', {
          className: 'text-xs text-muted-foreground',
          text: projectProgress.openTasks(project.openTaskCount),
        }),
      ),
    );
  }

  function removeButton(member) {
    const button = ui.el(
      'button',
      {
        className: 'btn',
        attrs: {
          type: 'button',
          'data-variant': 'ghost',
          'data-size': 'icon-sm',
          'aria-label': `Remove ${member.name}`,
          title: `Remove ${member.name}`,
        },
      },
      ui.icon('user-minus'),
    );
    button.addEventListener('click', () => removeMember(member));
    return button;
  }

  function memberRow(member) {
    const face = ui.avatar(member.name);
    face.setAttribute('aria-hidden', 'true'); // the name is in the cell already
    return ui.el(
      'tr',
      {},
      ui.el(
        'td',
        {},
        ui.el(
          'span',
          { className: 'flex items-center gap-2' },
          face,
          ui.el('span', { text: member.name }),
        ),
      ),
      ui.el(
        'td',
        {},
        ui.el('span', {
          className: 'badge',
          text: ROLE_LABEL[member.role] ?? member.role,
          attrs: { 'data-variant': member.role === 'MANAGER' ? 'outline' : 'secondary' },
        }),
      ),
      ui.el('td', { className: 'text-right tabular-nums', text: String(member.openTaskCount) }),
      isManager ? ui.el('td', { className: 'w-12 text-right' }, removeButton(member)) : null,
    );
  }

  function showMembers(members) {
    membersTable.removeAttribute('aria-busy');
    const headings = ['Name', 'Role', 'Open tasks'];
    // Declarative: one header cell per heading, and one row per member
    const head = ui.el(
      'tr',
      {},
      ...headings.map((text) =>
        ui.el('th', {
          text,
          className: text === 'Open tasks' ? 'text-right' : '',
          attrs: { scope: 'col' },
        }),
      ),
      isManager
        ? ui.el(
            'th',
            { attrs: { scope: 'col' } },
            ui.el('span', { className: 'sr-only', text: 'Actions' }),
          )
        : null,
    );
    membersTable.replaceChildren(
      ui.el(
        'div',
        { className: 'table-container' },
        ui.el(
          'table',
          { className: 'table' },
          ui.el('thead', {}, head),
          ui.el('tbody', {}, ...members.map(memberRow)),
        ),
      ),
    );
  }

  function showSettings(project) {
    readOnlyNote.hidden = isManager;
    details.hidden = !isManager;
    addForm.hidden = !isManager;
    // Do not overwrite what a manager is typing when the overview reloads
    if (isManager && !detailsForm.contains(document.activeElement)) {
      detailsForm.elements.name.value = project.name;
      detailsForm.elements.description.value = project.description;
    }
    showMembers(project.members);
  }

  async function load() {
    summary.setAttribute('aria-busy', 'true');
    ui.skeletonRows(membersTable, SKELETON_ROWS); // 1. loading
    try {
      user = await layout.userReady;
      const project = await api.get(`/projects/${projectId}/overview`);
      isManager = project.members.some(
        (member) => member.id === user.id && member.role === 'MANAGER',
      );
      showSummary(project); // 2. success (a project always has at least its manager)
      showSettings(project);
    } catch (error) {
      summary.replaceChildren();
      summary.removeAttribute('aria-busy');
      // 403 / 404: project.js already shows the server's message for the whole page, so the
      // tab stays empty instead of repeating it
      if (PAGE_ERRORS.includes(error.status)) {
        membersTable.replaceChildren();
        membersTable.removeAttribute('aria-busy');
        return;
      }
      ui.errorState(membersTable, error, load); // 3. error: the server's message + "Try again"
    }
  }

  async function removeMember(member) {
    const tasksNote =
      member.openTaskCount > 0
        ? `${member.name}'s ${projectProgress.openTasks(member.openTaskCount)} in this project become unassigned. Done tasks keep their assignee.`
        : `${member.name} has no open tasks in this project.`;
    const isConfirmed = await ui.confirm({
      title: `Remove ${member.name} from the project?`,
      body: `${tasksNote} They lose access straight away.`,
      confirmLabel: 'Remove member',
      destructive: true,
    });
    if (!isConfirmed) return;
    try {
      const result = await api.delete(`/projects/${projectId}/members/${member.id}`);
      ui.toast({
        category: 'success',
        title: `${member.name} removed`,
        description: `${projectProgress.openTasks(result.unassignedTaskCount)} unassigned`,
      });
      if (member.id === user.id) {
        location.href = 'projects.html'; // a manager who removed themselves has no access left
        return;
      }
      await load();
    } catch (error) {
      // e.g. 409 "A project needs at least one manager…" from the server
      ui.toast({ category: 'error', title: 'Could not remove member', description: error.message });
    }
  }

  detailsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    detailsMessage.textContent = '';
    const { name, description } = detailsForm.elements;
    try {
      // The server trims and validates (name 1–100, description up to 1000 characters)
      const project = await api.patch(`/projects/${projectId}`, {
        name: name.value,
        description: description.value,
      });
      projectName.textContent = project.name;
      document.title = `${project.name} – TaskFlow`;
      ui.toast({ category: 'success', title: 'Project saved', description: project.name });
      document.activeElement?.blur();
      await load();
    } catch (error) {
      detailsMessage.textContent = error.message; // e.g. "Project name is required"
    }
  });

  addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    addMessage.textContent = '';
    const { email, role } = addForm.elements;
    try {
      const member = await api.post(`/projects/${projectId}/members`, {
        email: email.value.trim(),
        role: role.value,
      });
      addForm.reset();
      ui.toast({
        category: 'success',
        title: `${member.name} added`,
        description: `As ${ROLE_LABEL[member.role].toLowerCase()}`,
      });
      await load();
    } catch (error) {
      addMessage.textContent = error.message; // e.g. 404 "User not found", 409 already a member
    }
  });

  load();
})();
