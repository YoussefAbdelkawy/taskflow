/* global api, layout, ui */
// FR6/FR9: show prerequisites and let project managers search, add and remove them.
(() => {
  const taskId = encodeURIComponent(new URLSearchParams(location.search).get('id'));
  const section = document.getElementById('dependencies');
  const endpoint = `/tasks/${taskId}/dependencies`;
  let candidates = [];
  let search = '';

  function renderCandidates(list) {
    // Hidden until the manager types, so the panel stays short on a big project
    list.hidden = search === '';
    if (list.hidden) return;
    const filtered = candidates.filter((candidate) =>
      candidate.title.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
    );
    if (filtered.length === 0) {
      list.replaceChildren(
        ui.el('li', {
          className: 'px-3 py-2 text-xs text-muted-foreground',
          text: 'No tasks match your search.',
        }),
      );
      return;
    }

    list.replaceChildren(
      ...filtered.map((candidate) => {
        const button = ui.el(
          'button',
          {
            className: 'row-link w-full text-left',
            attrs: { type: 'button', 'aria-label': `Add ${candidate.title} as a prerequisite` },
          },
          ui.el('span', { className: 'min-w-0 flex-1 truncate', text: candidate.title }),
          ui.statusDot(candidate.status),
          ui.el('span', {
            className: 'text-xs text-muted-foreground',
            text: ui.STATUS[candidate.status].label,
          }),
        );
        button.addEventListener('click', () => addDependency(candidate.id));
        return ui.el('li', {}, button);
      }),
    );
  }

  function render({ prerequisites, isBlocked }, canManage) {
    const content = [
      ui.el('h2', { className: 'font-medium', text: 'Dependencies' }),
      isBlocked
        ? ui.el('span', {
            className: 'badge mt-2',
            text: 'Blocked',
            attrs: { 'data-variant': 'destructive' },
          })
        : null,
    ];
    const list = ui.el('ul', {
      className: 'mt-3 divide-y rounded-lg border bg-card',
      attrs: { 'aria-label': 'Task prerequisites' },
    });

    if (prerequisites.length === 0) {
      list.append(
        ui.el('li', {
          className: 'px-3 py-2 text-xs text-muted-foreground',
          text: 'No prerequisites',
        }),
      );
    } else {
      list.replaceChildren(
        ...prerequisites.map((prerequisite) => {
          const taskLink = ui.el('a', {
            className: 'min-w-0 flex-1 truncate hover:underline',
            text: prerequisite.title,
            attrs: { href: `task.html?id=${prerequisite.id}` },
          });
          const row = ui.el(
            'div',
            { className: 'flex items-center gap-2 px-3 py-2' },
            ui.statusDot(prerequisite.status),
            taskLink,
            ui.el('span', {
              className: 'text-xs text-muted-foreground',
              text: ui.STATUS[prerequisite.status].label,
            }),
          );
          if (canManage) {
            const remove = ui.el('button', {
              className: 'btn',
              text: 'Remove',
              attrs: {
                type: 'button',
                'data-variant': 'ghost',
                'data-size': 'sm',
                'aria-label': `Remove dependency on ${prerequisite.title}`,
              },
            });
            remove.addEventListener('click', () => removeDependency(prerequisite.id));
            row.append(remove);
          }
          return ui.el('li', {}, row);
        }),
      );
    }
    content.push(list);

    if (canManage) {
      const searchInput = ui.el('input', {
        className: 'input mt-4',
        attrs: {
          type: 'search',
          placeholder: 'Search tasks to add',
          'aria-label': 'Search dependency candidates',
        },
      });
      searchInput.addEventListener('input', () => {
        search = searchInput.value.trim();
        renderCandidates(candidateList);
      });
      const candidateList = ui.el('ul', {
        className: 'mt-2 divide-y rounded-lg border bg-card',
        attrs: { 'aria-label': 'Available dependency candidates' },
      });
      renderCandidates(candidateList);
      content.push(searchInput, candidateList);
    }
    section.removeAttribute('aria-busy');
    section.replaceChildren(...content.filter(Boolean));
  }

  function showError(error) {
    ui.errorState(section, error, load);
  }

  async function changeDependency(method, dependsOnId) {
    try {
      if (method === 'add') {
        await api.post(endpoint, { dependsOnId });
        ui.toast({ category: 'success', title: 'Dependency added' });
      } else {
        await api.delete(`${endpoint}/${dependsOnId}`);
        ui.toast({ category: 'success', title: 'Dependency removed' });
      }
      await load();
    } catch (error) {
      ui.toast({
        category: 'error',
        title: method === 'add' ? 'Could not add dependency' : 'Could not remove dependency',
        description: error.message,
      });
    }
  }

  const addDependency = (dependsOnId) => changeDependency('add', dependsOnId);
  const removeDependency = (dependsOnId) => changeDependency('remove', dependsOnId);

  async function load() {
    ui.skeletonRows(section);
    try {
      const user = await layout.userReady;
      const task = await api.get(`/tasks/${taskId}`);
      const [dependencies, members] = await Promise.all([
        api.get(endpoint),
        api.get(`/projects/${task.projectId}/members`),
      ]);
      const me = members.find((member) => member.id === user.id);
      const canManage = me?.role === 'MANAGER';
      candidates = canManage ? await api.get(`${endpoint}/candidates`) : [];
      search = '';
      render(dependencies, canManage);
    } catch (error) {
      showError(error);
    }
  }

  load();
})();
