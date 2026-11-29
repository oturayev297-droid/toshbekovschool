import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";

const ROUNDS = 10;

/** Parol xeshi (bcrypt). Ochiq parol hech qayerda saqlanmaydi va logga yozilmaydi */
export const hashPassword = (plain: string) => bcrypt.hash(plain, ROUNDS);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

/** Vaqt bo'yicha farqni yashirish uchun: foydalanuvchi topilmasa ham bir xil ish bajariladi */
const DUMMY = bcrypt.hashSync("dummy-password-0", ROUNDS);
export const verifyDummy = (plain: string) => bcrypt.compare(plain, DUMMY);

/** Bir martalik parol: o'xshash belgilarsiz, 10 belgi (harf + raqam kafolatlangan) */
const LETTERS = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";
export function tempPassword() {
  const all = LETTERS + DIGITS;
  const chars = Array.from({ length: 8 }, () => all[randomInt(all.length)]);
  chars.push(LETTERS[randomInt(LETTERS.length)], DIGITS[randomInt(DIGITS.length)]);
  return chars.join("");
}
