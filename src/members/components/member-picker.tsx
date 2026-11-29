"use client";

import { useId, useState } from "react";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { Initial } from "@/components/nav/side-nav";
import { inputBase } from "@/components/ui/field";
import {
  findMembers,
  hasMobile,
  type PickableMember,
} from "@/members/member-search";
import { formatMobile } from "@/members/phone";

/** Members listed before anything is typed. */
const newestCount = 6;
/** Matches listed for a search; the rest are a few more letters away. */
const matchCount = 8;

/**
 * Picks one member from a long list: a search box over the name, member
 * number and mobile, with the newest members listed before anything is
 * typed. Once picked, the member is shown on their own, large, so it's
 * plain who the save will go to; "Change" goes back to the list. Sends the
 * choice as a hidden `name` field (empty until something is picked).
 */
export function MemberPicker<T extends PickableMember>({
  members,
  value,
  onChange,
  name = "memberId",
  label = "Member",
}: {
  members: T[];
  value: string | null;
  onChange: (id: string | null) => void;
  name?: string;
  label?: string;
}) {
  const [query, setQuery] = useState("");
  const searchId = useId();
  const listId = useId();
  const selected = members.find((member) => member.id === value) ?? null;
  const { shown, total } = findMembers(
    members,
    query,
    query.trim() ? matchCount : newestCount,
  );

  return (
    <div>
      <input type="hidden" name={name} value={selected?.id ?? ""} />

      {selected ? (
        <div>
          <p className="text-sm font-medium">{label}</p>
          <div className="mt-1.5 flex items-center gap-3 rounded-tile bg-ink p-3 text-white">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-control bg-white text-base font-semibold text-ink"
            >
              {selected.fullName.trim().charAt(0).toUpperCase() || "?"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold break-words">
                {selected.fullName}
              </span>
              <MemberLine member={selected} className="text-white/70" />
            </span>
            <button
              type="button"
              onClick={() => onChange(null)}
              className="min-h-10 shrink-0 rounded-control px-3 text-sm font-medium ring-1 ring-white/30 transition-colors ring-inset hover:bg-white hover:text-ink"
            >
              Change
            </button>
          </div>
        </div>
      ) : (
        <div>
          <label htmlFor={searchId} className="text-sm font-medium">
            {label}
          </label>
          <div className="relative mt-1.5">
            <NavIconSvg
              icon="search"
              className="pointer-events-none absolute top-1/2 left-3.5 size-[1.1rem] -translate-y-1/2 text-muted"
            />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // Enter searches, it doesn't save. With one match left it
                // picks that one.
                if (event.key !== "Enter") return;
                event.preventDefault();
                if (query.trim() && total === 1) onChange(shown[0].id);
              }}
              placeholder="Name, member ID or mobile"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-controls={listId}
              className={`${inputBase} pl-10`}
            />
          </div>

          <p
            className="mt-3 px-1 text-xs font-semibold tracking-[0.12em] text-muted uppercase"
            aria-live="polite"
          >
            {!query.trim()
              ? members.length
                ? "Newest members"
                : "No members without an account"
              : total
                ? `${total} ${total === 1 ? "match" : "matches"}`
                : "No match"}
          </p>

          {shown.length > 0 && (
            <ul
              id={listId}
              aria-label="Members"
              className="mt-1.5 divide-y divide-line overflow-hidden rounded-tile ring-1 ring-line"
            >
              {shown.map((member) => (
                <li key={member.id}>
                  <button
                    type="button"
                    onClick={() => onChange(member.id)}
                    className="flex min-h-14 w-full items-center gap-3 bg-white px-3 py-2 text-left transition-colors hover:bg-canvas focus-visible:bg-canvas focus-visible:outline-none"
                  >
                    <Initial
                      name={member.fullName}
                      className="size-10 text-sm"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {member.fullName}
                      </span>
                      <MemberLine member={member} className="text-muted" />
                    </span>
                    <NavIconSvg
                      icon="chevronRight"
                      className="size-4 shrink-0 text-muted"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {query.trim() && total === 0 && (
            <p className="mt-1.5 rounded-tile bg-canvas px-3 py-3 text-sm text-muted">
              Nobody without an account matches. Check the spelling, or try
              their member ID or mobile.
            </p>
          )}
          {total > shown.length && (
            <p className="mt-2 px-1 text-sm text-muted">
              {query.trim()
                ? `Showing ${shown.length} of ${total}. Type more to narrow it down.`
                : `${total.toLocaleString("en-IN")} in all. Search to find anyone else.`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/** "IP-0042 · 98765 43210" */
function MemberLine({
  member,
  className,
}: {
  member: PickableMember;
  className: string;
}) {
  return (
    <span className={`block truncate text-sm tabular-nums ${className}`}>
      <span className="font-mono">{member.memberCode}</span>
      {" · "}
      {hasMobile(member.phone) ? formatMobile(member.phone) : "No mobile"}
    </span>
  );
}
