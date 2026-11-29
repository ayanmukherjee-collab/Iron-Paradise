import {
  batchHours,
  batchLabels,
  type Batch,
  type Batches,
} from "@/attendance/batches";
import { NavIconSvg } from "@/components/nav/nav-icons";
import Link from "@/components/ui/link";
import { Dial, Meter } from "@/components/ui/viz";

/**
 * Today at the gym as one dark card: a ring of who's in out of everyone
 * current, and a bar per batch. Shared by Home and Attendance. With `href`
 * the whole card is the link (and shows an arrow); without it, it's a plain
 * card.
 */
export function TodayCard({
  inToday,
  current,
  morning,
  evening,
  batches,
  openNow,
  href,
  className = "",
}: {
  inToday: number;
  current: number;
  morning: number;
  evening: number;
  batches: Batches;
  openNow: Batch | null;
  /** Makes the card a link, e.g. to the attendance page. */
  href?: string;
  className?: string;
}) {
  // Both bars are a share of everyone current, as the ring is.
  const everyone = Math.max(current, 1);
  const body = (
    <>
      <div className="flex items-center justify-between gap-3">
        <h2 className="card-title">
          <NavIconSvg icon="attendance" className="size-5" />
          Today
        </h2>
        <span className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-badge px-2 py-1 text-xs font-medium ${openNow ? "bg-white text-ink" : "bg-white/10 text-white/60"}`}
          >
            <span
              className={`size-1.5 rounded-full ${openNow ? "bg-ink motion-safe:animate-pulse" : "bg-white/40"}`}
            />
            {openNow ? batchLabels[openNow] : "Closed"}
          </span>
          {href && (
            <NavIconSvg
              icon="arrow"
              className="size-4 text-white/50 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            />
          )}
        </span>
      </div>

      <div className="mt-5 flex flex-1 items-center gap-5 sm:gap-7">
        <Dial
          value={inToday}
          max={current}
          size={128}
          stroke={10}
          tone="dark"
          label={`${inToday} of ${current} members in today`}
        >
          <span className="flex flex-col items-center">
            <span className="text-4xl font-semibold tracking-tight tabular-nums">
              {inToday}
            </span>
            <span className="mt-1 text-xs text-white/55 tabular-nums">
              of {current}
            </span>
          </span>
        </Dial>
        <div className="min-w-0 flex-1 space-y-4">
          <BatchBar
            icon="sun"
            label={batchLabels.morning}
            hours={batchHours(batches, "morning")}
            value={morning}
            max={everyone}
            open={openNow === "morning"}
          />
          <BatchBar
            icon="moon"
            label={batchLabels.evening}
            hours={batchHours(batches, "evening")}
            value={evening}
            max={everyone}
            open={openNow === "evening"}
          />
        </div>
      </div>
    </>
  );

  const shell = `flex flex-col card-dark p-5 sm:p-6 ${className}`;
  return href ? (
    <Link
      href={href}
      className={`group ${shell} transition-colors hover:bg-graphite`}
    >
      {body}
    </Link>
  ) : (
    <section aria-label="Today" className={shell}>
      {body}
    </section>
  );
}

function BatchBar({
  icon,
  label,
  hours,
  value,
  max,
  open,
}: {
  icon: "sun" | "moon";
  label: string;
  hours: string;
  value: number;
  max: number;
  open: boolean;
}) {
  return (
    <div title={`${label} · ${hours}`}>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span
          className={`flex items-center gap-1.5 ${open ? "text-white" : "text-white/60"}`}
        >
          <NavIconSvg icon={icon} className="size-4" />
          <span className="sr-only">{label}</span>
          <span className="truncate text-xs" aria-hidden="true">
            {hours}
          </span>
        </span>
        <span className="font-semibold tabular-nums">{value}</span>
      </div>
      <Meter
        value={value}
        max={max}
        tone="dark"
        label={`${label}: ${value}`}
        className="mt-1.5"
      />
    </div>
  );
}
