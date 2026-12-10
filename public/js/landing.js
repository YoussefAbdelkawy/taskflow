// US13-1: the landing page is public. If a saved token still works, swap the
// "Sign in / Get started" buttons for "Open dashboard". It uses fetch directly (not api.js),
// because api.js sends any 401 to the login page and visitors must be able to stay here.
(async () => {
  const readToken = () => {
    try {
      return localStorage.getItem('taskflow.token');
    } catch {
      return null; // blocked storage: treat as a visitor
    }
  };
  const token = readToken();
  if (!token) return;

  try {
    const response = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } });
    if (!response.ok) return;
  } catch {
    return; // server unreachable: keep the visitor buttons
  }
  document.querySelectorAll('[data-visitor]').forEach((element) => element.classList.add('hidden'));
  document.querySelectorAll('[data-member]').forEach((element) => {
    element.classList.remove('hidden');
    if (element.tagName !== 'A') element.classList.add('flex');
  });
})();
