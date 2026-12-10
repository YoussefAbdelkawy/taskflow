/* global api */
// US13-2 sign up: check every field (same rules as AuthService.register), send them, keep the
// token and open the dashboard. The server is still the judge: its message is shown if it refuses.
const registerForm = document.getElementById('register-form');
const registerError = document.getElementById('register-error');
const registerButton = registerForm.querySelector('button[type="submit"]');

const PASSWORD_RULE = /^(?=.*[a-z])(?=.*\d).{8,72}$/i;

function showFieldError(input, message) {
  document.getElementById(`${input.id}-error`).textContent = message;
  input.setAttribute('aria-invalid', String(Boolean(message)));
}

// Declarative: one [input, message when wrong] pair per field; '' means the field is fine
function problemsIn({ name, email, password, confirm }) {
  return [
    [name, name.value.trim() ? '' : 'Enter your name'],
    [
      email,
      !email.value.trim()
        ? 'Enter your email address'
        : email.validity.valid
          ? ''
          : 'This is not an email address',
    ],
    [
      password,
      PASSWORD_RULE.test(password.value)
        ? ''
        : 'Use at least 8 characters with a letter and a number',
    ],
    [
      confirm,
      !confirm.value
        ? 'Type the password again'
        : confirm.value === password.value
          ? ''
          : 'The passwords do not match',
    ],
  ];
}

function fieldsAreValid() {
  const problems = problemsIn(registerForm.elements);
  problems.forEach(([input, message]) => showFieldError(input, message));
  const firstWrong = problems.find(([, message]) => message);
  firstWrong?.[0].focus();
  return !firstWrong;
}

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  registerError.textContent = '';
  if (!fieldsAreValid()) return;
  const { name, email, password } = registerForm.elements;

  registerButton.disabled = true;
  try {
    const { token } = await api.post('/auth/register', {
      name: name.value.trim(),
      email: email.value.trim(),
      password: password.value,
    });
    api.setToken(token);
    location.href = 'index.html';
  } catch (error) {
    registerError.textContent = error.message; // e.g. "An account with this email already exists"
    registerButton.disabled = false;
  }
});

// Coming back with Back must not show the password that was typed before
window.addEventListener('pageshow', () => {
  registerForm.elements.password.value = '';
  registerForm.elements.confirm.value = '';
});
