"use client";

// The payments list (brief §4.5): one row per member, with their money in
// words under their name (the same words as the Members list). Anyone who
// owes gets a Record button that opens the record-payment form. Rows arrive
// already computed from the ledger; TanStack Table only sorts and searches
// them here.
import {
  columnFilteringFeature,
  createColumnHelper,
  createFilteredRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
  type SortingState,
} from "@tanstack/react-table";
import Link from "@/components/ui/link";
import { useMemo, useState, type ReactNode } from "react";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { inputBase } from "@/components/ui/field";
import { Menu, MenuHeading, MenuOption } from "@/components/ui/menu";
import { formatShortDate, type IsoDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import { joinParts, moneyWords } from "@/payments/components/money-words";
import { standingLabels } from "@/payments/describe";
import type { Standing } from "@/payments/ledger";
import type { SheetRow } from "@/payments/queries";

/** A sheet row plus plain-text keys the table can sort dates by. */
type Row = SheetRow & { nextDueKey: string; lastPaidKey: string };

const features = tableFeatures({
  columnFilteringFeature,
  globalFilteringFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: { text: sortFn_text, alphanumeric: sortFn_alphanumeric },
});

const helper = createColumnHelper<typeof features, Row>();
const searchable = new Set(["fullName", "memberCode", "phone"]);
// The table's markup is written by hand below; these columns only tell the
// table what it can sort by and search in.
const columns = helper.columns([
  helper.accessor("fullName", { sortFn: "text" }),
  helper.accessor("memberCode", { sortFn: "alphanumeric" }),
  helper.accessor("phone", { enableSorting: false }),
  helper.accessor("owedPaise", {}),
  helper.accessor("nextDueKey", { sortFn: "text" }),
  helper.accessor("lastPaidKey", { sortFn: "text" }),
]);

const sortOptions: {
  id: string;
  label: string;
  desc: boolean;
  /** How the count line above the list names this order. */
  note: string;
}[] = [
  { id: "owedPaise", label: "Most owed", desc: true, note: "most owed first" },
  { id: "fullName", label: "Name, A to Z", desc: false, note: "A to Z" },
  {
    id: "nextDueKey",
    label: "Next due, soonest",
    desc: false,
    note: "next due first",
  },
  {
    id: "lastPaidKey",
    label: "Paid most recently",
    desc: true,
    note: "latest payment first",
  },
  { id: "memberCode", label: "Member ID", desc: false, note: "by member ID" },
];

type StandingFilter = Standing | "all" | "inactive";

const standingFilters: { key: StandingFilter; label: string }[] = [
  { key: "all", label: "Current" },
  { key: "overdue", label: standingLabels.overdue },
  { key: "due", label: standingLabels.due },
  { key: "paid", label: standingLabels.paid },
  // ₹0 members aren't listed (web/src/pages/payments.tsx), so no "Free".
  { key: "inactive", label: "Inactive" },
];

function keepRow(row: SheetRow, filter: StandingFilter): boolean {
  if (filter === "inactive") return !row.isActive;
  if (!row.isActive) return false;
  return filter === "all" || row.standing === filter;
}

export function PaymentSheet({
  rows,
  today,
  claimMemberIds,
}: {
  rows: SheetRow[];
  today: IsoDate;
  /** Members with a UPI payment waiting in "To confirm". */
  claimMemberIds?: Set<string>;
}) {
  const [filter, setFilter] = useState<StandingFilter>("all");
  // Owers first; ties keep the A to Z order the rows arrive in.
  const [sorting, setSorting] = useState<SortingState>([
    { id: "owedPaise", desc: true },
  ]);
  const [globalFilter, setGlobalFilter] = useState("");
  // Stable between renders so the table keeps its row models. Members with
  // no date sort last either way.
  const data = useMemo<Row[]>(
    () =>
      rows
        .filter((row) => keepRow(row, filter))
        .map((row) => ({
          ...row,
          nextDueKey: row.nextDue ?? "9999-12-31",
          lastPaidKey: row.lastPayment?.paidOn ?? "0000-01-01",
        })),
    [rows, filter],
  );

  const table = useTable({
    features,
    columns,
    data,
    getRowId: (row) => row.memberId,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: "includesString",
    getColumnCanGlobalFilter: (column) => searchable.has(column.id),
    enableSortingRemoval: false,
  });
  const shown = table.getRowModel().rows;
  const sortedBy =
    sortOptions.find((option) => option.id === sorting[0]?.id) ??
    sortOptions[0];

  return (
    <div>
      <div className="flex items-center gap-2">
        <label className="relative block flex-1">
          <span className="sr-only">Search payments</span>
          <NavIconSvg
            icon="search"
            className="pointer-events-none absolute top-1/2 left-3.5 size-[1.1rem] -translate-y-1/2 text-muted"
          />
          <input
            type="search"
            value={globalFilter}
            onChange={(event) => setGlobalFilter(event.target.value)}
            placeholder="Name, phone or ID"
            className={`${inputBase} pl-10`}
          />
        </label>
        <Menu label="Sort" icon="filter" badge={sortedBy.label}>
          {(close) => (
            <>
              <MenuHeading>Sort by</MenuHeading>
              {sortOptions.map((option) => (
                <MenuOption
                  key={option.id}
                  selected={option.id === sortedBy.id}
                  onSelect={() => {
                    setSorting([{ id: option.id, desc: option.desc }]);
                    close();
                  }}
                >
                  {option.label}
                </MenuOption>
              ))}
            </>
          )}
        </Menu>
      </div>

      <div
        role="group"
        aria-label="Filter by payment standing"
        className="-mx-4 mt-3 [scrollbar-width:none] overflow-x-auto px-4 sm:mx-0 sm:px-0"
      >
        <div className="flex gap-2">
          {standingFilters.map(({ key, label }) => {
            const count = rows.filter((row) => keepRow(row, key)).length;
            // An empty filter is hidden unless it's the one picked.
            if (key !== "all" && count === 0 && filter !== key) return null;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className="chip"
              >
                {label}
                <span
                  className={`tabular-nums ${filter === key ? "text-white/60" : "text-muted"}`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <p className="mt-3 px-1 text-sm text-muted tabular-nums">
        {shown.length} {shown.length === 1 ? "member" : "members"},{" "}
        {sortedBy.note}
      </p>

      {shown.length === 0 ? (
        <div className="mt-3 rounded-card bg-white p-6 text-center shadow-card">
          <p className="text-muted">
            {globalFilter.trim()
              ? `No one matches "${globalFilter.trim()}"`
              : "No members with a fee yet"}
          </p>
          {globalFilter && (
            <button
              type="button"
              onClick={() => setGlobalFilter("")}
              className="mt-3 btn-chip"
            >
              Clear search
            </button>
          )}
        </div>
      ) : (
        <ul aria-label="Members and what they owe" className="mt-3 list-card">
          {shown.map(({ original: row }) => (
            <li
              key={row.memberId}
              className="relative flex min-h-16 items-center gap-3 list-row py-3 transition-colors hover:bg-canvas/50"
            >
              <span className="min-w-0 flex-1">
                <Link
                  href={`/app/members/${row.memberId}`}
                  className="block truncate font-medium after:absolute after:inset-0 after:content-['']"
                >
                  {row.fullName}
                </Link>
                <span className="block truncate text-sm text-muted">
                  {joinParts(
                    rowParts(row, today, !!claimMemberIds?.has(row.memberId)),
                  )}
                </span>
              </span>
              {row.owedPaise > 0 ? (
                <Link
                  href={`/app/members/${row.memberId}/pay`}
                  aria-label={`Record a payment for ${row.fullName}`}
                  className="relative z-10 btn-chip shrink-0 px-3"
                >
                  Record
                </Link>
              ) : (
                <NavIconSvg
                  icon="chevronRight"
                  className="size-5 shrink-0 text-muted"
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * A row's line under the name: what they owe (in ink), their status, a UPI
 * payment waiting, their last payment, and their code last, so it's the
 * part a narrow phone cuts off.
 */
function rowParts(row: Row, today: IsoDate, upiWaiting: boolean): ReactNode[] {
  return [
    row.isActive ? moneyWords(row, today, { paidUp: true }) : null,
    !row.isActive ? "Inactive" : row.frozen ? "Frozen" : null,
    upiWaiting ? (
      <span className="font-medium text-ink">UPI payment to confirm</span>
    ) : null,
    row.lastPayment
      ? `Last paid ${formatPaise(row.lastPayment.amountPaise)} on ${formatShortDate(row.lastPayment.paidOn, today)}`
      : "No payments yet",
    row.memberCode,
  ];
}
