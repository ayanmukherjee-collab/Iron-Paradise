// Finding one member in a long list by whatever the person at the desk
// knows: part of the name, the member number off a fee slip, or a few digits
// of the mobile.

export interface PickableMember {
  id: string;
  memberCode: string;
  fullName: string;
  phone: string;
  createdAt: Date;
}

/** Imported members with no usable number carry this placeholder. */
export function hasMobile(phone: string): boolean {
  return /[1-9]/.test(phone);
}

/** Newest first; a batch added at once falls back to the member number. */
function newestFirst(a: PickableMember, b: PickableMember): number {
  return (
    b.createdAt.getTime() - a.createdAt.getTime() ||
    b.memberCode.localeCompare(a.memberCode, "en", { numeric: true })
  );
}

/**
 * How well a member matches, lower is better, or null for no match:
 * 0 the exact member number ("42", "0042", "IP-42"), 1 part of the number,
 * 2 the name starts with it, 3 every word starts a word of the name
 * ("rah ku" for Rahul Kumar), 4 anywhere in the name, 5 the mobile.
 */
function score(member: PickableMember, query: string): number | null {
  const needle = query.toLowerCase().replace(/\s+/g, " ");
  const digits = query.replace(/\D/g, "");
  const onlyCode = /^(ip)?[\s-]*\d+$/i.test(query);
  const codeDigits = member.memberCode.replace(/\D/g, "");

  if (onlyCode && digits.length <= codeDigits.length) {
    if (Number(digits) === Number(codeDigits)) return 0;
    if (codeDigits.includes(digits)) return 1;
  }
  if (member.memberCode.toLowerCase().includes(needle)) return 1;

  const name = member.fullName.toLowerCase().replace(/\s+/g, " ").trim();
  if (name.startsWith(needle)) return 2;
  const words = name.split(" ");
  if (
    needle
      .split(" ")
      .every((part) => words.some((word) => word.startsWith(part)))
  )
    return 3;
  if (name.includes(needle)) return 4;

  if (digits.length >= 3 && hasMobile(member.phone)) {
    if (member.phone.includes(digits)) return 5;
  }
  return null;
}

/**
 * The members to show for a search: the newest ones when it's empty, else
 * the best matches first (newest first among equals). `total` counts every
 * match, so the list can say when there are more than it shows.
 */
export function findMembers<T extends PickableMember>(
  members: T[],
  rawQuery: string,
  limit: number,
): { shown: T[]; total: number } {
  const query = rawQuery.trim();
  if (!query) {
    return {
      shown: [...members].sort(newestFirst).slice(0, limit),
      total: members.length,
    };
  }
  const matches = members
    .map((member) => ({ member, score: score(member, query) }))
    .filter(
      (entry): entry is { member: T; score: number } => entry.score !== null,
    )
    .sort((a, b) => a.score - b.score || newestFirst(a.member, b.member))
    .map((entry) => entry.member);
  return { shown: matches.slice(0, limit), total: matches.length };
}
