import type { ReactNode } from "react";
import { NavIconSvg } from "@/components/nav/nav-icons";
import Link from "@/components/ui/link";

/**
 * One tappable row in a `list-card`: a title over a muted line, with a
 * chevron on the right. The whole row is the link, edge to edge, so it's an
 * easy target on a phone. The same shape as the rows in Settings.
 */
export function LinkRow({
  href,
  title,
  detail,
}: {
  href: string;
  title: string;
  /** One muted line; it may hold a word in ink, such as what they owe. */
  detail?: ReactNode;
}) {
  return (
    <li className="list-row">
      <Link
        href={href}
        className="-mx-5 flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-canvas/50 sm:-mx-6 sm:px-6"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          {detail && (
            <span className="block truncate text-sm text-muted">{detail}</span>
          )}
        </span>
        <NavIconSvg
          icon="chevronRight"
          className="size-5 shrink-0 text-muted"
        />
      </Link>
    </li>
  );
}
