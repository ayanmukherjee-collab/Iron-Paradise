// The UPI payment link a member's pay screen opens (owner's decision of
// 2026-11-28: no payment gateway). On Android, upi://pay offers every UPI
// app installed (Google Pay, PhonePe, Paytm…) with the payee and amount
// filled in; the member only enters their PIN. The same text as a QR code
// works from any UPI app's scanner, on iPhones and computers too.
//
// Only the basic fields: pa (payee UPI ID), pn (payee name), am (amount in
// rupees, two decimals), cu (INR) and tn (a note the gym sees in its
// payment history). Merchant fields like tr and mc are left out: without a
// verified merchant code some apps refuse links that carry them.

/** UPI apps show about this much of a note. */
export const maxNoteLength = 50;

export interface UpiPayment {
  upiId: string;
  name: string;
  amountPaise: number;
  note: string;
}

/** Percent-encodes a value, keeping "@" readable as the apps expect. */
function encode(value: string): string {
  return encodeURIComponent(value).replace(/%40/g, "@");
}

export function upiLink({
  upiId,
  name,
  amountPaise,
  note,
}: UpiPayment): string {
  const fields: [string, string][] = [
    ["pa", upiId.trim()],
    ["pn", name.trim()],
    ["am", (amountPaise / 100).toFixed(2)],
    ["cu", "INR"],
    ["tn", note.trim().slice(0, maxNoteLength)],
  ];
  return `upi://pay?${fields
    .filter(([, value]) => value !== "")
    .map(([key, value]) => `${key}=${encode(value)}`)
    .join("&")}`;
}

/** "IP-0048 · 3 months": who paid and for how long, for the gym's history. */
export function paymentNote(memberCode: string, months: number): string {
  return `${memberCode} · ${months} ${months === 1 ? "month" : "months"}`;
}

/** A plausible UPI ID: name@bank. */
export function isUpiId(value: string): boolean {
  return /^[A-Za-z0-9._-]{2,100}@[A-Za-z]{2,64}$/.test(value.trim());
}
