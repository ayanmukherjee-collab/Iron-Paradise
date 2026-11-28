import { LogoMark } from "@/components/brand/logo-mark";
import type { IsoDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import type { MembershipStatus } from "@/members/billing";

const statusLabels: Record<MembershipStatus, string> = {
  active: "Active",
  frozen: "Frozen",
  free: "Free",
  inactive: "Inactive",
};

const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** "Nov 2026": the member-since line, card style. */
function monthYear(date: IsoDate): string {
  const [year, month] = date.split("-").map(Number);
  return `${months[month - 1]} ${year}`;
}

/** "16 Dec" */
function dayMonth(date: IsoDate): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${months[month - 1]}`;
}

/**
 * The member's card: who they are and where they stand, shaped like a
 * membership card (credit-card proportions) in the gym's black, with
 * manga screentone and the iP mark. Real text throughout, so it reads
 * aloud and scales with the phone's font size.
 *
 * It sizes itself to its own width (a container query), not the screen's.
 * On a narrow phone, or with a large font size, the bottom row turns into
 * two columns with the amount due on a line of its own, and a long name
 * takes two lines. Nothing is cut off: the card keeps its shape while the
 * text fits and grows taller when it doesn't.
 */
export function MemberCard({
  fullName,
  memberCode,
  status,
  startsOn,
  feePaise,
  nextDue,
  owedPaise,
}: {
  fullName: string;
  memberCode: string;
  status: MembershipStatus;
  startsOn: IsoDate | null;
  feePaise: number | null;
  nextDue: IsoDate | null;
  owedPaise: number;
}) {
  const owes = owedPaise > 0;
  return (
    <section
      aria-label="Membership card"
      // No overflow-hidden here: with it, aspect-ratio pins the height and
      // cuts off the bottom row. Without it the aspect ratio is only a
      // minimum; the decoration is clipped in its own layer below. The card
      // is the container its contents measure, so padding sits one level in.
      className="@container relative isolate flex aspect-[1.586/1] w-full flex-col rounded-panel bg-ink text-white shadow-float"
    >
      {/* Screentone fading in from the top right, and a ghosted mark. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 overflow-hidden rounded-panel"
      >
        <div className="absolute inset-0 screentone [mask-image:radial-gradient(120%_100%_at_100%_0%,black,transparent_62%)] text-white/[0.13]" />
        <div className="absolute -right-8 -bottom-10 text-white/[0.05]">
          <LogoMark className="h-48 w-auto @xs:h-56 @md:h-64" />
        </div>
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />
      </div>

      <div className="flex flex-1 flex-col p-4 @xs:p-5 @md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="flex items-center gap-2 whitespace-nowrap">
            <LogoMark className="h-5 w-auto @xs:h-6" />
            <span className="font-display text-base leading-none tracking-wide uppercase @xs:text-lg">
              Iron Paradise
            </span>
          </p>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-badge px-2 py-1 text-xs font-semibold ${status === "active" ? "bg-white text-ink" : "bg-white/10 text-white ring-1 ring-white/25 ring-inset"}`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${status === "active" ? "bg-ink motion-safe:animate-pulse" : "bg-white/60"}`}
            />
            {statusLabels[status]}
          </span>
        </div>

        <div className="mt-auto min-w-0 pt-4">
          <p className="text-[0.65rem] font-semibold tracking-[0.2em] text-white/50 uppercase">
            Member
          </p>
          <p className="mt-1 line-clamp-2 font-display text-[1.75rem] leading-[1.05] tracking-wide break-words uppercase @xs:text-3xl @md:text-4xl">
            {fullName}
          </p>
          <p className="mt-2 font-mono text-base font-semibold tracking-[0.18em] text-white/85 @xs:text-lg @md:text-xl">
            {memberCode}
          </p>
        </div>

        {/* Three across from a 304px card (a 360px phone) up; two below. */}
        <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 border-t border-white/15 pt-3 text-sm @min-[19rem]:grid-cols-3">
          <CardFact
            label="Since"
            value={startsOn ? monthYear(startsOn) : "—"}
          />
          <CardFact
            label="Fee"
            value={
              feePaise === null
                ? "—"
                : feePaise === 0
                  ? "Free"
                  : `${formatPaise(feePaise)}/mo`
            }
          />
          {/* Narrow: the whole second line, so the amount is never squeezed. */}
          <div className="col-span-2 min-w-0 @min-[19rem]:col-span-1">
            {owes ? (
              <CardFact label="Due now" value={formatPaise(owedPaise)} alert />
            ) : (
              <CardFact
                label="Next due"
                value={nextDue ? dayMonth(nextDue) : "—"}
              />
            )}
          </div>
        </dl>
      </div>
    </section>
  );
}

function CardFact({
  label,
  value,
  alert = false,
}: {
  label: string;
  value: string;
  alert?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.65rem] font-semibold tracking-[0.14em] text-white/50 uppercase">
        {label}
      </dt>
      <dd className="mt-0.5 flex items-center gap-1.5 font-semibold tabular-nums">
        {alert && (
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-full bg-blaze"
          />
        )}
        {/* Wraps rather than hides: a cut-off amount is worse than two lines. */}
        <span className="min-w-0 break-words">{value}</span>
      </dd>
    </div>
  );
}
