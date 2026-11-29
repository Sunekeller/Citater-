import bcrypt from "bcryptjs";

const COST = 12;

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash.startsWith("$2")) return false; // fx importeret bruger uden adgangskode
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

/** Bruges til brugere, der ikke må kunne logge ind (fx oprettet ved import). */
export const DISABLED_PASSWORD = "!";
