// The list rows the Settings page is built from.
import type { ReactNode } from "react";
import { NavIconSvg } from "@/components/nav/nav-icons";

/**
 * One setting as a list row: what it is now, with an Edit toggle that opens
 * the form underneath.
 */
export function Row({
  title,
  detail,
  badge,
  children,
}: {
  title: string;
  detail: string;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <details className="group -mx-5 sm:-mx-6">
      <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-5 py-3 transition-colors select-none hover:bg-canvas/50 sm:px-6 [&::-webkit-details-marker]:hidden">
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
      <div className="details-body border-t border-line px-5 pt-4 pb-5 sm:px-6">
        {children}
      </div>
    </details>
  );
}

/** The last row of a list: a + that opens the form for a new entry. */
export function AddRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <li className="list-row">
      <details className="group -mx-5 sm:-mx-6">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 font-medium transition-colors select-none hover:bg-canvas/50 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="flex size-7 items-center justify-center rounded-full bg-ink text-white transition-transform duration-200 group-open:rotate-45">
            <NavIconSvg icon="plus" className="size-4" />
          </span>
          {label}
        </summary>
        <div className="details-body border-t border-line px-5 pt-4 pb-5 sm:px-6">
          {children}
        </div>
      </details>
    </li>
  );
}
