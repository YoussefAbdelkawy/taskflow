/* global api, layout, ui */
// FR12 US12-1: settings.html. The switches come from GET /me/notification-preferences, so a new
// notification type shows up here without changing this page (NFR12).
(() => {
  const switches = document.getElementById('notification-switches');
  const themeInputs = [...document.querySelectorAll('#theme-choices input')];

  // Optimistic: the switch moves at once and goes back if the server refuses
  async function save(input, { type, label }) {
    input.disabled = true;
    try {
      await api.put('/me/notification-preferences', { [type]: input.checked });
      ui.toast({ category: 'success', title: `${label} is ${input.checked ? 'on' : 'off'}` });
    } catch (error) {
      input.checked = !input.checked;
      ui.toast({ category: 'error', title: 'Could not save', description: error.message });
    } finally {
      input.disabled = false;
      input.focus();
    }
  }

  function switchRow(preference) {
    const id = `notify-${preference.type}`;
    const input = ui.el('input', {
      className: 'input',
      attrs: { type: 'checkbox', role: 'switch', id, 'aria-describedby': `${id}-help` },
    });
    input.checked = preference.isEnabled;
    input.addEventListener('change', () => save(input, preference));
    return ui.el(
      'div',
      { className: 'flex items-center justify-between gap-4 px-4 py-3' },
      ui.el(
        'div',
        {},
        ui.el('label', { className: 'font-medium', text: preference.label, attrs: { for: id } }),
        ui.el('p', {
          className: 'text-xs text-muted-foreground',
          text: preference.description,
          attrs: { id: `${id}-help` },
        }),
      ),
      input,
    );
  }

  async function loadSwitches() {
    ui.skeletonRows(switches);
    try {
      const preferences = await api.get('/me/notification-preferences');
      switches.removeAttribute('aria-busy');
      switches.replaceChildren(...preferences.map(switchRow));
    } catch (error) {
      ui.errorState(switches, error, loadSwitches);
    }
  }

  function showTheme() {
    themeInputs.forEach((input) => {
      input.checked = input.value === layout.getTheme();
    });
  }

  themeInputs.forEach((input) =>
    input.addEventListener('change', () => layout.setTheme(input.value)),
  );
  document.addEventListener('taskflow:theme-changed', showTheme); // changed in the user menu
  showTheme();
  ui.skeletonRows(switches);
  layout.userReady
    .then((user) => {
      document.getElementById('profile-name').value = user.name;
      document.getElementById('profile-email').value = user.email;
      return loadSwitches();
    })
    .catch((error) => ui.errorState(switches, error));
})();
