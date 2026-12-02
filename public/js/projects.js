/* global api, layout, ui, projectProgress */
// FR10 projects page: one row per project I belong to (name, description, members, progress,
// open tasks; US10-2 AC3) and the "New project" dialog. Four states: loading skeleton, empty,
// error with "Try again", and the list.
(() => {
  const list = document.getElementById('project-list');
  const newButton = document.getElementById('new-project');
  const dialog = document.getElementById('new-project-dialog');
  const form = document.getElementById('new-project-form');
  const message = document.getElementById('new-project-message');

  function projectRow(project) {
    const link = ui.el(
      'a',
      {
        className:
          'flex flex-col gap-3 px-4 py-3 hover:bg-muted/50 focus-visible:bg-muted/50 sm:flex-row sm:items-center sm:gap-6',
        attrs: { href: `project.html?id=${encodeURIComponent(project.id)}` },
      },
      ui.el(
        'div',
        { className: 'min-w-0 flex-1' },
        ui.el('p', { className: 'truncate font-medium', text: project.name }), // text, never HTML
        ui.el('p', {
          className: 'truncate text-xs text-muted-foreground',
          text: project.description || 'No description',
        }),
      ),
      projectProgress.avatars(project.members),
      ui.el(
        'div',
        { className: 'w-full sm:w-40' },
        ui.el(
          'div',
          { className: 'flex justify-between text-xs text-muted-foreground' },
          ui.el('span', { text: projectProgress.openTasks(project.openTaskCount) }),
          ui.el('span', { className: 'tabular-nums', text: `${project.progress}%` }),
        ),
        projectProgress.bar(project, 'mt-1.5'),
      ),
    );
    // The link's accessible name is the project name, not every text inside the row
    link.setAttribute('aria-label', project.name);
    return ui.el('li', {}, link);
  }

  function showEmpty() {
    const action = ui.el('button', {
      className: 'btn',
      text: 'New project',
      attrs: { type: 'button', 'data-size': 'sm' },
    });
    action.addEventListener('click', openDialog);
    ui.empty(list, {
      icon: 'folder-kanban',
      title: 'No projects yet',
      body: 'Create a project, then add your team from its Settings tab.',
      action,
    });
  }

  async function load() {
    ui.skeletonRows(list); // 1. loading
    try {
      await layout.userReady;
      const projects = await api.get('/projects');
      if (projects.length === 0) {
        showEmpty(); // 2. empty
        return;
      }
      list.removeAttribute('aria-busy');
      // Declarative: one row per project returned by the API (3. success)
      list.replaceChildren(ui.el('ul', { className: 'divide-y' }, ...projects.map(projectRow)));
    } catch (error) {
      ui.errorState(list, error, load); // 4. error: the server's message + "Try again"
    }
  }

  function openDialog() {
    form.reset();
    message.textContent = '';
    dialog.showModal();
    form.elements.name.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.textContent = '';
    const { name, description } = form.elements;
    try {
      // The server trims and validates (1–100 characters); its message is shown as it is
      const project = await api.post('/projects', {
        name: name.value,
        description: description.value,
      });
      dialog.close();
      ui.toast({ category: 'success', title: 'Project created', description: project.name });
      await load();
    } catch (error) {
      message.textContent = error.message;
    }
  });

  newButton.addEventListener('click', openDialog);
  document.getElementById('new-project-cancel').addEventListener('click', () => dialog.close());

  load();
})();
