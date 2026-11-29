import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../../config/index.js';
import { Admin } from '../../db/models.js';
import { AppError } from '../../utils/AppError.js';

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

const toPublic = ({ id, email, name, lastLoginAt }) => ({ id, email, name, lastLoginAt });

export const adminPasswordVersion = (admin) =>
  createHash('sha256').update(admin.passwordHash).digest('hex').slice(0, 12);

export async function login({ email, password }) {
  const admin = await Admin.findOne({ where: { email: email.toLowerCase() } });
  const valid = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !valid) throw new AppError('Email or password is incorrect', 'INVALID_CREDENTIALS', 401);

  await admin.update({ lastLoginAt: new Date() });
  const token = jwt.sign(
    { sub: admin.id, email: admin.email, role: 'admin', pv: adminPasswordVersion(admin) },
    config.jwtSecret,
    { algorithm: 'HS256', expiresIn: config.jwtExpiresIn },
  );
  return { token, admin: toPublic(admin) };
}

export async function me(id) {
  const admin = await Admin.findByPk(id);
  if (!admin) throw new AppError('Account no longer exists', 'UNAUTHENTICATED', 401);
  return toPublic(admin);
}

export async function changePassword(id, { currentPassword, newPassword }) {
  const admin = await Admin.findByPk(id);
  if (!admin || !(await bcrypt.compare(currentPassword, admin.passwordHash))) {
    throw new AppError('Current password is incorrect', 'INVALID_CREDENTIALS', 401);
  }
  await admin.update({ passwordHash: await bcrypt.hash(newPassword, 12) });
}
