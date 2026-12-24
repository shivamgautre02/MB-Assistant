/**
 * Digits with the country code, as WhatsApp uses them. "+91 96734 37109",
 * "9673437109" and "09673437109" all become "919673437109". Ten digits count as
 * an Indian number only when there is no "+": +65 numbers have ten digits too.
 */
export function phoneDigits(phone: string | null | undefined) {
  const text = (phone ?? "").trim();
  const digits = text.replace(/\D/g, "").replace(/^0+/, "");
  return digits.length === 10 && !text.startsWith("+") ? `91${digits}` : digits;
}

/** Numbers the bot must never answer or store: family, friends, suppliers. `phone` is digits with country code. */
export function isIgnoredNumber(phone: string) {
  return (process.env.AI_IGNORE_NUMBERS ?? "").split(/[,;\n]/).map(phoneDigits).filter(Boolean).includes(phone);
}
