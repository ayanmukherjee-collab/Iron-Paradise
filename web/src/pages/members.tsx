// Mirrors src/app/app/members/page.tsx.
import { useState, type ReactNode } from "react";
import { Form, useSearchParams } from "react-router";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { inputBase } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { LinkRow } from "@/components/ui/link-row";
import { formatShortDate, todayAtGym } from "@/lib/dates";
import type { MembershipStatus } from "@/members/billing";
import { joinParts, moneyWords } from "@/payments/components/money-words";
import { useViewer, viewerCan } from "../auth/viewer";
import { listMembers, type MemberSummary } from "../data/members";
import { Loaded, useLoad, useTitle } from "../data/use-load";

const filters = {
  current: {
    label: "Current",
    keep: (m: MemberSummary) => m.status !== "inactive",
  },
  overdue: {
    label: "Overdue",
    keep: (m: MemberSummary) => m.standing === "overdue",
  },
  due: {
    label: "Due soon",
    keep: (m: MemberSummary) => m.standing === "due",
  },
  quiet: { label: "Gone quiet", keep: (m: MemberSummary) => m.goneQuiet },
  frozen: {
    label: "Frozen",
    keep: (m: MemberSummary) => m.status === "frozen",
  },
  free: { label: "Free", keep: (m: MemberSummary) => m.status === "free" },
  inactive: {
    label: "Inactive",
    keep: (m: MemberSummary) => m.status === "inactive",
  },
  all: { label: "All", keep: () => true },
} as const;

type FilterKey = keyof typeof filters;

const statusLabels: Record<MembershipStatus, string> = {
  active: "Active",
  frozen: "Frozen",
  free: "Free",
  inactive: "Inactive",
};

// Only owners and managers see who owes what; trainers get the rest.
const paymentFilters = new Set<FilterKey>(["overdue", "due"]);

// Rows drawn before "Show all", so a long list stays quick on a phone;
// search and the filters still cover everyone.
const firstRows = 50;

function matchesSearch(member: MemberSummary, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  const digits = query.replace(/\D/g, "");
  return (
    member.fullName.toLowerCase().includes(needle) ||
    member.memberCode.toLowerCase().includes(needle) ||
    (digits.length >= 3 && member.phone.includes(digits))
  );
}

export function MembersPage() {
  const viewer = useViewer();
  useTitle("Members");
  const [params, setParams] = useSearchParams();
  const seesPayments = viewerCan(viewer, "payments.viewSheet");
  const filterKeys = (Object.keys(filters) as FilterKey[]).filter(
    (key) => seesPayments || !paymentFilters.has(key),
  );
  const wanted = params.get("filter");
  const filter: FilterKey =
    wanted && filterKeys.includes(wanted as FilterKey)
      ? (wanted as FilterKey)
      : "current";
  // The list follows the box as it's typed in. The address keeps a copy, so
  // coming back from a member (or pressing Go) finds the same list.
  const [text, setText] = useState(() => (params.get("q") ?? "").slice(0, 60));
  const query = text.trim();
  const search = (value: string) => {
    setText(value);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value.trim()) next.set("q", value.trim());
        else next.delete("q");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  const state = useLoad(() => listMembers(viewer), [viewer.userId], "members");
  const everyone = state.status === "ready" ? state.data : [];
  const today = todayAtGym();
  const shown = everyone
    .filter(filters[filter].keep)
    .filter((member) => matchesSearch(member, query));
  const counts = Object.fromEntries(
    filterKeys.map((key) => [key, everyone.filter(filters[key].keep).length]),
  ) as Record<FilterKey, number>;
  const showAll = params.get("show") === "all";
  const drawn = showAll ? shown : shown.slice(0, firstRows);
  // Empty filters stay out of the way, unless one is picked.
  const chips = filterKeys.filter(
    (key) =>
      key === "current" || key === "all" || key === filter || counts[key] > 0,
  );

  return (
    <section>
      <header className="page-header flex items-center justify-between gap-3">
        <h1 className="page-title">Members</h1>
        {viewerCan(viewer, "members.edit") && (
          <Link
            href="/app/members/new"
            className="btn-dark min-h-11 shrink-0 gap-1.5 px-4"
          >
            <NavIconSvg icon="plus" className="size-5" />
            Add member
          </Link>
        )}
      </header>

      <Form role="search" className="relative mt-5">
        <input type="hidden" name="filter" value={filter} />
        <label className="sr-only" htmlFor="member-search">
          Search members
        </label>
        <NavIconSvg
          icon="search"
          className="pointer-events-none absolute top-1/2 left-3.5 size-[1.1rem] -translate-y-1/2 text-muted"
        />
        <input
          id="member-search"
          name="q"
          type="search"
          value={text}
          onChange={(event) => search(event.target.value)}
          maxLength={60}
          placeholder="Name, phone or member ID"
          className={`${inputBase} pr-4 pl-10`}
        />
      </Form>

      <div
        role="group"
        aria-label="Filter members"
        className="-mx-4 mt-3 [scrollbar-width:none] overflow-x-auto px-4 sm:mx-0 sm:px-0"
      >
        <div className="flex gap-2">
          {chips.map((key) => (
            <Link
              key={key}
              href={{ query: { filter: key, ...(query ? { q: query } : {}) } }}
              aria-current={key === filter ? "page" : undefined}
              className="chip"
            >
              {filters[key].label}
              <span
                className={`tabular-nums ${key === filter ? "text-white/60" : "text-muted"}`}
              >
                {counts[key]}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {state.status !== "ready" ? (
        <div className="mt-4">
          <Loaded state={state}>{() => null}</Loaded>
        </div>
      ) : shown.length === 0 ? (
        <div className="mt-4 rounded-card bg-white p-6 text-center text-muted shadow-card">
          <p>{everyone.length === 0 ? "No members yet" : "No match"}</p>
          {text && (
            <button
              type="button"
              onClick={() => search("")}
              className="mt-3 btn-chip min-h-11"
            >
              Clear search
            </button>
          )}
        </div>
      ) : (
        <ul className="mt-4 list-card">
          {drawn.map((member) => (
            <LinkRow
              key={member.id}
              href={`/app/members/${member.id}`}
              title={member.fullName}
              detail={
                <>
                  {joinParts(memberParts(member, today))}
                  {!member.hasAccount && (
                    <span className="sr-only">, no app account</span>
                  )}
                </>
              }
            />
          ))}
        </ul>
      )}

      {drawn.length < shown.length && (
        <Link
          href={{
            query: { filter, ...(query ? { q: query } : {}), show: "all" },
          }}
          className="mt-3 block rounded-card bg-white p-4 text-center text-sm font-semibold shadow-card transition-colors hover:bg-canvas/50"
        >
          Show all {shown.length}
        </Link>
      )}
    </section>
  );
}

/**
 * A member's line under their name, in words: what they owe (the one part
 * in ink), then status, gone quiet and last visit, with their code last so
 * it's the part a narrow phone cuts off.
 */
function memberParts(member: MemberSummary, today: string): ReactNode[] {
  const parts: ReactNode[] = [
    moneyWords({ ...member, frozen: member.status === "frozen" }, today),
  ];
  if (member.status !== "active") parts.push(statusLabels[member.status]);
  if (member.goneQuiet) parts.push("Gone quiet");
  parts.push(
    member.lastVisit
      ? member.lastVisit === today
        ? "In today"
        : `Last in ${formatShortDate(member.lastVisit, today)}`
      : "No visits yet",
  );
  parts.push(member.memberCode);
  return parts;
}
