// List rows that open to show a form: Settings, and the member page's
// Manage list.
import type { ReactNode } from "react";
import { NavIconSvg, type NavIcon } from "@/components/nav/nav-icons";

/**
 * Rows in one group: opening one closes whichever other is open, so the
 * page never turns into a stack of forms (native, no script). Each page
 * passes its own group name.
 */
const defaultGroup = "settings-row";

/** The tappable top of a row; payment rows reuse it. */
export const rowSummaryClass =
  "flex min-h-16 cursor-pointer list-none items-center gap-3 px-5 py-3 transition-colors select-none hover:bg-canvas/50 sm:px-6 [&::-webkit-details-marker]:hidden";

/** What a row shows once open. */
export const rowBodyClass =
  "details-body border-t border-line px-5 pt-4 pb-5 sm:px-6";

/**
 * One setting as a list row: what it is now, with an Edit toggle that opens
 * the form underneath. Goes inside an `<li className="list-row">`.
 */
export function Row({
  title,
  detail,
  badge,
  group = defaultGroup,
  children,
}: {
  title: string;
  detail: string;
  badge?: string;
  group?: string;
  children: ReactNode;
}) {
  return (
    <details name={group} className="group -mx-5 sm:-mx-6">
      <summary className={rowSummaryClass}>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate font-medium">{title}</span>
            {badge && (
              <span className="rounded-badge bg-canvas px-2 py-0.5 text-xs text-muted">
                {badge}
              </span>
            )}
          </span>
          <span className="block truncate text-sm text-muted">{detail}</span>
        </span>
        <NavIconSvg
          icon="chevronDown"
          className="size-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180"
        />
        <span className="sr-only">Edit</span>
      </summary>
      <div className={rowBodyClass}>{children}</div>
    </details>
  );
}

/**
 * The last row of a list: its label, with a muted icon where other rows
 * have their chevron (a + that turns into an × while open, by default).
 */
export function AddRow({
  label,
  icon = "plus",
  group = defaultGroup,
  children,
}: {
  label: string;
  icon?: NavIcon;
  group?: string;
  children: ReactNode;
}) {
  return (
    <li className="list-row">
      <details name={group} className="group -mx-5 sm:-mx-6">
        <summary className={rowSummaryClass}>
          <span className="min-w-0 flex-1 font-medium">{label}</span>
          <NavIconSvg
            icon={icon}
            className={`size-5 shrink-0 text-muted transition-transform duration-200 ${icon === "plus" ? "group-open:rotate-45" : ""}`}
          />
        </summary>
        <div className={rowBodyClass}>{children}</div>
      </details>
    </li>
  );
}
