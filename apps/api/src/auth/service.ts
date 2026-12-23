import type { UserDto } from '@mc/shared';
import bcrypt from 'bcryptjs';
import { eq, type SQL } from 'drizzle-orm';
import type { Db } from '../db/client';
import { patients, users, type PatientRow, type UserRow } from '../db/schema';

const ADMIN_DISPLAY_NAME = 'Administrator';

let placeholderHash: string | undefined;

/**
 * A real bcrypt hash of a random value. Comparing against it when the email is unknown makes a
 * failed login take as long as a wrong password, so response times do not reveal which emails
 * have accounts.
 */
function hashForUnknownUser(): string {
  placeholderHash ??= bcrypt.hashSync(crypto.randomUUID(), 10);
  return placeholderHash;
}

function toUserDto({ user, patient }: { user: UserRow; patient: PatientRow | null }): UserDto {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    displayName: patient?.fullName ?? ADMIN_DISPLAY_NAME,
    patientId: user.patientId,
  };
}

async function findUserWithPatient(db: Db, condition: SQL) {
  const [row] = await db
    .select({ user: users, patient: patients })
    .from(users)
    .leftJoin(patients, eq(patients.id, users.patientId))
    .where(condition);

  return row;
}

/** The user for these credentials, or null. Emails are compared lowercased. */
export async function verifyCredentials(
  db: Db,
  email: string,
  password: string,
): Promise<UserDto | null> {
  const row = await findUserWithPatient(db, eq(users.email, email.trim().toLowerCase()));

  const passwordMatches = await bcrypt.compare(
    password,
    row?.user.passwordHash ?? hashForUnknownUser(),
  );

  if (!row || !passwordMatches) return null;

  return toUserDto(row);
}

export async function findUserDto(db: Db, userId: string): Promise<UserDto | null> {
  const row = await findUserWithPatient(db, eq(users.id, userId));

  return row ? toUserDto(row) : null;
}
