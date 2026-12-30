/** Checksum validators (ported from app/pii_detector.py). */

const TW_LETTER_WEIGHTS = {
  A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17, I: 34, J: 18, K: 19, L: 20, M: 21,
  N: 22, O: 35, P: 23, Q: 24, R: 25, S: 26, T: 27, U: 28, V: 29, W: 32, X: 30, Y: 31, Z: 33,
};
const TW_OLD_ARC_SECOND = { A: 0, B: 1, C: 2, D: 3 };

/** Validate Taiwan National ID ([A-Z][12]\d{8}) or ARC ([A-Z][ABCD89]\d{8}). */
export function isValidTwId(raw) {
  const value = String(raw).replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z][1289ABCD]\d{8}$/.test(value)) return false;
  const first = TW_LETTER_WEIGHTS[value[0]];
  const digits = [Math.floor(first / 10), first % 10];
  const second = value[1];
  digits.push(second in TW_OLD_ARC_SECOND ? TW_OLD_ARC_SECOND[second] : Number(second));
  for (const ch of value.slice(2)) digits.push(Number(ch));
  const weights = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1];
  const total = digits.reduce((sum, d, i) => sum + d * weights[i], 0);
  return total % 10 === 0;
}

/** Validate Hong Kong Identity Card ([A-Z]{1,2}\d{6}\(?[0-9A]\)?). */
export function isValidHkId(raw) {
  const value = String(raw).replace(/[\s()]/g, "").toUpperCase();
  const m = /^([A-Z]{1,2})(\d{6})([0-9A])$/.exec(value);
  if (!m) return false;
  const [, prefix, body, check] = m;
  const code = (c) => c.charCodeAt(0) - 65 + 10;
  const vals = prefix.length === 1 ? [36, code(prefix[0])] : [code(prefix[0]), code(prefix[1])];
  for (const c of body) vals.push(Number(c));
  const weights = [9, 8, 7, 6, 5, 4, 3, 2];
  const total = vals.reduce((sum, v, i) => sum + v * weights[i], 0);
  const expected = (11 - (total % 11)) % 11;
  return check === (expected === 10 ? "A" : String(expected));
}

const CN_ID_WEIGHTS = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
const CN_ID_CHECK = "10X98765432";

/** Validate 18-digit PRC Resident Identity Card. */
export function isValidCnId(raw) {
  const value = String(raw).replace(/[\s-]/g, "").toUpperCase();
  if (!/^\d{17}[\dX]$/.test(value)) return false;
  const y = Number(value.slice(6, 10));
  const mo = Number(value.slice(10, 12));
  const d = Number(value.slice(12, 14));
  if (y < 1900 || y > 2035) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return false;
  const total = CN_ID_WEIGHTS.reduce((sum, w, i) => sum + Number(value[i]) * w, 0);
  return value[17] === CN_ID_CHECK[total % 11];
}

/** Validate 13-19 digit payment card number via Luhn algorithm. */
export function isValidLuhn(raw) {
  const digits = String(raw).replace(/[\s-]/g, "");
  if (!/^\d+$/.test(digits) || digits.length < 13 || digits.length > 19) return false;
  if (new Set(digits).size <= 1) return false;
  let total = 0;
  [...digits].reverse().forEach((ch, idx) => {
    let n = Number(ch);
    if (idx % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    total += n;
  });
  return total % 10 === 0;
}

/** Validate Taiwan 8-digit Unified Business Number (統一編號). */
export function isValidTwTaxId(raw) {
  const digits = String(raw).replace(/\s/g, "");
  if (!/^\d{8}$/.test(digits)) return false;
  const weights = [1, 2, 1, 2, 1, 2, 4, 1];
  let total = 0;
  for (let i = 0; i < 8; i++) {
    const p = Number(digits[i]) * weights[i];
    total += Math.floor(p / 10) + (p % 10);
  }
  if (total % 5 === 0 || total % 10 === 0) return true;
  return digits[6] === "7" && ((total + 1) % 5 === 0 || (total + 1) % 10 === 0);
}

/** Validate IBAN via ISO 13616 mod-97 check. */
export function isValidIban(raw) {
  const value = String(raw).replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(value)) return false;
  const rearranged = value.slice(4) + value.slice(0, 4);
  let rem = 0;
  for (let i = 0; i < rearranged.length; i++) {
    const ch = rearranged.charCodeAt(i);
    if (ch >= 65 && ch <= 90) {
      const val = ch - 55; // A=10..Z=35
      rem = (rem * 100 + val) % 97;
    } else {
      rem = (rem * 10 + (ch - 48)) % 97;
    }
  }
  return rem === 1;
}
