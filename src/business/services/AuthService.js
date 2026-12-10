const { ValidationError, UnauthorizedError, ConflictError } = require('../errors/AppError');

const WRONG_LOGIN = 'Wrong email or password';
const PLEASE_LOG_IN = 'Please log in';

const NAME_MAX = 80;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 72; // long enough for passphrases, short enough to keep hashing cheap
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LETTER_AND_DIGIT = /^(?=.*[a-z])(?=.*\d)/i;

// Emails are compared in lower case, so "Sara@x.com" and "sara@x.com" are one account.
const normaliseEmail = (email) =>
  String(email ?? '')
    .trim()
    .toLowerCase();

// Declarative: each field is a list of [broken?, message] rules; the first broken one wins.
const SIGN_UP_RULES = Object.freeze({
  name: [
    [(name) => !name, 'Name is required'],
    [(name) => name.length > NAME_MAX, `Name must be ${NAME_MAX} characters or fewer`],
  ],
  email: [
    [(email) => !email, 'Email is required'],
    [(email) => !EMAIL_FORMAT.test(email), 'Enter a valid email address'],
  ],
  password: [
    [(password) => !password, 'Password is required'],
    [
      (password) => password.length < PASSWORD_MIN,
      `Password must be at least ${PASSWORD_MIN} characters`,
    ],
    [
      (password) => password.length > PASSWORD_MAX,
      `Password must be ${PASSWORD_MAX} characters or fewer`,
    ],
    [(password) => !LETTER_AND_DIGIT.test(password), 'Password must contain a letter and a number'],
  ],
});

const firstProblem = (fields) =>
  Object.entries(SIGN_UP_RULES)
    .flatMap(([field, rules]) => rules.map(([isBroken, message]) => ({ field, isBroken, message })))
    .find(({ field, isBroken }) => isBroken(fields[field]))?.message;

// Only these fields ever leave the service: never the passwordHash.
const toPublicUser = ({ id, name, email }) => ({ id, name, email });

/** Logs users in and out, and finds the logged-in user from a token. */
class AuthService {
  constructor({ userRepository, sessionRepository, passwordHasher }) {
    this.userRepository = userRepository;
    this.sessionRepository = sessionRepository;
    this.passwordHasher = passwordHasher;
  }

  /**
   * @param {{ email: string, password: string }} credentials
   * @returns {{ token: string, user: { id: number, name: string, email: string } }}
   * requires: email and password are non-empty strings
   * effects: starts a session and returns its token; throws ValidationError if a field is
   *          missing, UnauthorizedError (same message) for an unknown email or wrong password
   * modifies: the session store
   */
  login({ email, password } = {}) {
    // Imperative: guard clauses, step by step
    if (!email || !password) throw new ValidationError('Email and password are required');

    const user = this.userRepository.findByEmail(normaliseEmail(email));
    if (!user) throw new UnauthorizedError(WRONG_LOGIN);
    if (!this.passwordHasher.verify(password, user.passwordHash)) {
      throw new UnauthorizedError(WRONG_LOGIN);
    }

    return { token: this.sessionRepository.create(user.id), user: toPublicUser(user) };
  }

  /**
   * US13-2: a visitor creates their own account and is logged in straight away.
   * @param {{ name: string, email: string, password: string }} input
   * @returns {{ token: string, user: { id: number, name: string, email: string } }}
   * requires: nothing (every field is checked here)
   * effects: saves a new user with a hashed password and starts a session; throws
   *          ValidationError for the first invalid field, ConflictError if the email is used
   * modifies: the users table and the session store
   */
  register({ name, email, password } = {}) {
    const fields = {
      name: String(name ?? '').trim(),
      email: normaliseEmail(email),
      password: String(password ?? ''),
    };
    const problem = firstProblem(fields);
    if (problem) throw new ValidationError(problem);
    if (this.userRepository.findByEmail(fields.email)) {
      throw new ConflictError('An account with this email already exists');
    }

    const user = this.userRepository.create({
      name: fields.name,
      email: fields.email,
      passwordHash: this.passwordHasher.hash(fields.password),
    });
    return { token: this.sessionRepository.create(user.id), user: toPublicUser(user) };
  }

  /**
   * @param {string} token
   * effects: the token no longer works (nothing happens if it was unknown)
   * modifies: the session store
   */
  logout(token) {
    this.sessionRepository.delete(token);
  }

  /**
   * @param {string | undefined} token
   * @returns {{ id: number, name: string, email: string }}
   * effects: returns the logged-in user; throws UnauthorizedError('Please log in') if the
   *          token is missing, unknown, or its user no longer exists
   * modifies: nothing
   */
  getUserByToken(token) {
    if (!token) throw new UnauthorizedError(PLEASE_LOG_IN);

    const userId = this.sessionRepository.findUserId(token);
    const user = userId === null ? null : this.userRepository.findById(userId);
    if (!user) throw new UnauthorizedError(PLEASE_LOG_IN);

    return toPublicUser(user);
  }
}

module.exports = AuthService;
