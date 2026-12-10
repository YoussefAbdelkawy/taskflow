// FR13 (Youssef): visitors create their own account (US13-2).
const AuthService = require('../../../src/business/services/AuthService');
const { ValidationError, ConflictError } = require('../../../src/business/errors/AppError');
const SessionRepository = require('../../../src/data-access/repositories/SessionRepository');
const PasswordHasher = require('../../../src/data-access/security/PasswordHasher');
const { InMemoryUserRepository } = require('../helpers/inMemoryRepositories');

describe('AuthService.register (US13-2 sign up)', () => {
  const passwordHasher = new PasswordHasher();
  let userRepository;
  let service;
  const valid = { name: 'Laila Hassan', email: 'laila@taskflow.test', password: 'Secret123' };

  beforeEach(() => {
    userRepository = new InMemoryUserRepository();
    userRepository.create({
      name: 'Sara',
      email: 'sara@taskflow.test',
      passwordHash: passwordHasher.hash('secret123'),
    });
    service = new AuthService({
      userRepository,
      sessionRepository: new SessionRepository(),
      passwordHasher,
    });
  });

  it('US13-2 AC1: creates the account, logs the person in and never returns the password', () => {
    const result = service.register(valid);

    expect(typeof result.token).toBe('string');
    expect(result.user).toEqual({ id: 2, name: 'Laila Hassan', email: 'laila@taskflow.test' });
    expect(service.getUserByToken(result.token)).toEqual(result.user);
  });

  it('US13-2 AC1: stores a hash, not the password itself', () => {
    service.register(valid);

    const saved = userRepository.findByEmail('laila@taskflow.test');
    expect(saved.passwordHash).not.toContain('Secret123');
    expect(passwordHasher.verify('Secret123', saved.passwordHash)).toBe(true);
  });

  it('US13-2: trims the name and saves the email in lower case, so login ignores case', () => {
    service.register({ ...valid, name: '  Laila  ', email: '  Laila@TaskFlow.TEST ' });

    expect(userRepository.findByEmail('laila@taskflow.test').name).toBe('Laila');
    expect(service.login({ email: 'LAILA@taskflow.test', password: 'Secret123' }).user.name).toBe(
      'Laila',
    );
  });

  // Boundary values and equivalence classes for every field
  it.each([
    [{ name: '' }, 'Name is required'],
    [{ name: '   ' }, 'Name is required'],
    [{ name: 'x'.repeat(81) }, 'Name must be 80 characters or fewer'],
    [{ email: '' }, 'Email is required'],
    [{ email: 'laila' }, 'Enter a valid email address'],
    [{ email: 'laila@taskflow' }, 'Enter a valid email address'],
    [{ email: 'la ila@taskflow.test' }, 'Enter a valid email address'],
    [{ password: '' }, 'Password is required'],
    [{ password: 'Abc1234' }, 'Password must be at least 8 characters'],
    [{ password: 'abcdefgh' }, 'Password must contain a letter and a number'],
    [{ password: '12345678' }, 'Password must contain a letter and a number'],
    [{ password: 'a1'.repeat(37) }, 'Password must be 72 characters or fewer'],
  ])('US13-2 AC2: rejects %o with "%s"', (change, message) => {
    expect(() => service.register({ ...valid, ...change })).toThrow(new ValidationError(message));
    expect(userRepository.findAll()).toHaveLength(1);
  });

  it.each([
    [{ name: 'x'.repeat(80) }],
    [{ password: 'Abc12345' }],
    [{ password: 'a1'.repeat(36) }],
  ])('US13-2 AC2: accepts the boundary value %o', (change) => {
    expect(service.register({ ...valid, ...change }).user.email).toBe('laila@taskflow.test');
  });

  it('US13-2 AC2: rejects a missing body', () => {
    expect(() => service.register()).toThrow(new ValidationError('Name is required'));
  });

  it('US13-2 AC3: refuses an email that already has an account, whatever its case', () => {
    expect(() => service.register({ ...valid, email: 'SARA@taskflow.test' })).toThrow(
      new ConflictError('An account with this email already exists'),
    );
    expect(userRepository.findAll()).toHaveLength(1);
  });
});
