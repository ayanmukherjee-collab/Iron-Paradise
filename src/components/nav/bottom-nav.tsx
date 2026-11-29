"use client";

import Link from "@/components/ui/link";
import { useEffect, useState } from "react";
import { NavIconSvg, type NavIcon } from "@/components/nav/nav-icons";
import { Initial } from "@/components/nav/side-nav";
import {
  isActivePath as isActive,
  useCurrentPath,
} from "@/components/nav/use-current-path";

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
}

/**
 * Phone and tablet navigation: a floating white bar on the bottom edge.
 * Every tab shows its icon with its name under it; the current one is dark.
 * Pages that don't fit (Team, Analytics, Settings) and sign-out live behind
 * "More", under a line saying who is signed in (desk phones are shared).
 * Hidden on wide screens, where the sidebar takes over.
 */
export function BottomNav({
  items,
  more,
  person,
  signOut,
}: {
  items: NavItem[];
  more: NavItem[];
  person: { name: string; role: string };
  signOut: () => Promise<void>;
}) {
  const firstName = person.name.trim().split(/\s+/)[0] || person.name;
  const { current: pathname, markTapped } = useCurrentPath();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = more.some((item) => isActive(pathname, item.href));

  // Escape closes the panel; links close it on tap.
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) =>
      event.key === "Escape" && setMoreOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const slots = [
    ...items.map((item) => ({
      ...item,
      active: isActive(pathname, item.href) && !moreOpen,
    })),
    {
      href: null,
      label: "More",
      icon: "more" as const,
      active: moreOpen || moreActive,
    },
  ];

  return (
    <div className="lg:hidden">
      {moreOpen && (
        <>
          <button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-40 bg-ink/20 backdrop-blur-[2px]"
          />
          <div
            id="more-menu"
            className="fixed inset-x-4 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md origin-bottom rounded-card bg-white p-2 shadow-float motion-safe:animate-rise"
          >
            <div className="flex items-center gap-3 border-b border-line px-3 pt-2 pb-3">
              <Initial name={person.name} />
              <span className="min-w-0">
                <span className="block truncate font-semibold">
                  {person.name}
                </span>
                <span className="block text-sm text-muted">{person.role}</span>
              </span>
            </div>
            <ul className="pt-1">
              {more.map((item) => {
                const active = isActive(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={(event) => {
                        setMoreOpen(false);
                        markTapped(event, item.href);
                      }}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-14 items-center gap-3 rounded-tile px-3 text-[0.95rem] font-medium transition-colors ${
                        active ? "bg-ink text-white" : "hover:bg-canvas"
                      }`}
                    >
                      <span
                        className={`flex size-9 items-center justify-center rounded-control ${active ? "bg-white/15" : "bg-canvas"}`}
                      >
                        <NavIconSvg
                          icon={item.icon}
                          className="size-[1.15rem]"
                        />
                      </span>
                      {item.label}
                    </Link>
                  </li>
                );
              })}
              <li className="mt-2 border-t border-line pt-1">
                <form action={signOut}>
                  <button
                    type="submit"
                    className="flex min-h-14 w-full items-center gap-3 rounded-tile px-3 text-left text-[0.95rem] font-medium text-muted transition-colors hover:bg-canvas hover:text-ink"
                  >
                    <span className="flex size-9 items-center justify-center rounded-control bg-canvas">
                      <NavIconSvg icon="signOut" className="size-[1.15rem]" />
                    </span>
                    <span className="min-w-0 truncate">
                      Sign out of {firstName}
                    </span>
                  </button>
                </form>
              </li>
            </ul>
          </div>
        </>
      )}

      <nav
        aria-label="Sections"
        className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-tile bg-white/90 p-1.5 shadow-float ring-1 ring-line backdrop-blur-xl"
      >
        <ul className="flex items-center gap-0.5">
          {slots.map((slot) => {
            const content = (
              <>
                <NavIconSvg
                  icon={slot.icon}
                  className="size-[1.35rem] shrink-0"
                />
                <span className="tracking-tight whitespace-nowrap">
                  {slot.label}
                </span>
              </>
            );
            const cell = `flex h-14 w-full flex-col items-center justify-center gap-0.5 rounded-control text-[0.7rem] font-medium transition-colors ${
              slot.active
                ? "bg-ink text-white"
                : "text-ink/60 hover:bg-canvas hover:text-ink"
            }`;

            return (
              <li key={slot.label} className="min-w-0 flex-1">
                {slot.href ? (
                  <Link
                    href={slot.href}
                    onClick={(event) => {
                      setMoreOpen(false);
                      markTapped(event, slot.href);
                    }}
                    aria-current={slot.active ? "page" : undefined}
                    className={cell}
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    type="button"
                    aria-expanded={moreOpen}
                    aria-controls="more-menu"
                    onClick={() => setMoreOpen((open) => !open)}
                    className={cell}
                  >
                    {content}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
