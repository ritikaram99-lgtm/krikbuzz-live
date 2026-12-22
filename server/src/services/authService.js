import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { signToken } from '../utils/jwt.js';
import { validateLoginInput, validateSignupInput } from '../utils/validation.js';

function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

/**
 * Register a new FAN user and return a signed JWT + public user profile.
 * Role is always forced to FAN regardless of request payload.
 */
export async function signup(input) {
  const { name, email, password } = validateSignupInput(input);

  const existing = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });

  if (existing) {
    throw new AppError('An account with this email already exists', 409);
  }

  const passwordHash = await hashPassword(password);

  const user = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: 'FAN',
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });

  const token = signToken(user);

  return {
    token,
    user: toPublicUser(user),
  };
}

/**
 * Authenticate an existing user by email and password.
 */
export async function login(input) {
  const { email, password } = validateLoginInput(input);

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      role: true,
    },
  });

  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  const isValid = await verifyPassword(password, user.passwordHash);
  if (!isValid) {
    throw new AppError('Invalid email or password', 401);
  }

  const token = signToken(user);

  return {
    token,
    user: toPublicUser(user),
  };
}
