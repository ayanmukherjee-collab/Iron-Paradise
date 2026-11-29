// Mirrors src/app/app/settings/page.tsx.
import {
  dayLabel,
  rangeLabel,
  splitBatches,
  type Batches,
} from "@/bulletin/hours";
import { CrowdZones, FadeCurve } from "@/bulletin/components/crowd-charts";
import {
  DAY_KEYS,
  type CrowdSettings,
  type DayKey,
  type TimeRange,
} from "@/bulletin/types";
import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, inputBase, inputClass } from "@/components/ui/field";
import { AddRow, Row } from "@/components/ui/setting-row";
import { formatDate, todayAtGym } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import { PushToggle } from "@/notifications/components/push-toggle";
import {
  deleteClosure,
  saveClosure,
  saveCrowdSettings,
  saveDayHours,
} from "../actions/bulletin";
import { saveGoneQuietDays, savePlan } from "../actions/members";
import { useViewer, viewerCan } from "../auth/viewer";
import { getHoursSettings, type ClosureRow } from "../data/attendance";
import { nextYearClose } from "@/payments/year-close";
import {
  getClosedHistory,
  getGoneQuietDays,
  listPlans,
  type ClosedHistory,
  type Plan,
} from "../data/members";
import {
  getPaySettings,
  listPriceLists,
  priceListCounts,
  unlistedMembersByFee,
} from "../data/prices";
import { Loaded, useLoad, useTitle } from "../data/use-load";
import { env } from "../lib/env";
import {
  PriceListsSection,
  UpiRow,
  type PriceListsData,
} from "./settings-prices";

type SettingsData = {
  plans: Plan[];
  quietDays: number;
  hours: Awaited<ReturnType<typeof getHoursSettings>> | null;
  history: ClosedHistory | null;
  prices: PriceListsData | null;
};

async function loadPriceLists(): Promise<PriceListsData> {
  const [lists, counts, unlisted, pay] = await Promise.all([
    listPriceLists(),
    priceListCounts(),
    unlistedMembersByFee(),
    getPaySettings(),
  ]);
  return {
    lists,
    counts,
    unlisted,
    cardioPaise: pay.cardioPaise,
    upiId: pay.upiId,
    upiName: pay.upiName,
  };
}

/**
 * Every staff account has Settings: notifications for everyone, closures
 * for the owner and managers, and the gym's setup for the owner. Only what
 * the viewer may change is loaded and shown.
 */
export function SettingsPage() {
  useTitle("Settings");
  const viewer = useViewer();
  const isOwner = viewerCan(viewer, "plans.edit");
  const canClose = viewerCan(viewer, "bulletin.publish");
  const state = useLoad(
    async (): Promise<SettingsData> => {
      const [plans, quietDays, hours, history, prices] = await Promise.all([
        isOwner ? listPlans() : Promise.resolve([]),
        isOwner ? getGoneQuietDays() : Promise.resolve(30),
        canClose ? getHoursSettings() : Promise.resolve(null),
        isOwner ? getClosedHistory() : Promise.resolve(null),
        isOwner ? loadPriceLists() : Promise.resolve(null),
      ]);
      return { plans, quietDays, hours, history, prices };
    },
    [viewer.userId, viewer.role],
    "settings",
  );
  return <Loaded state={state}>{(data) => <SettingsView {...data} />}</Loaded>;
}

/**
 * One column of sections, each a title, at most one short line, and one
 * list. Every row opens its own form; only one is open at a time.
 */
function SettingsView({
  plans,
  quietDays,
  hours,
  history,
  prices,
}: SettingsData) {
  const today = todayAtGym();
  const viewer = useViewer();
  const isOwner = viewerCan(viewer, "plans.edit");
  const canCrowd = viewerCan(viewer, "checkin.settings");

  return (
    <div className="space-y-6">
      <header className="page-header">
        <h1 className="page-title">Settings</h1>
      </header>

      <div className="max-w-3xl space-y-6">
        {!env.vapidPublicKey && !hours && (
          <p className="rounded-card bg-white p-6 text-center text-muted shadow-card">
            Nothing to change here
          </p>
        )}

        {env.vapidPublicKey && (
          <section>
            <h2 className="px-1 section-title">Notifications</h2>
            <p className="mt-1 px-1 text-sm text-muted">
              Each phone is turned on separately.
            </p>
            <ul className="mt-3 list-card">
              <li className="flex min-h-16 items-center list-row py-3">
                <PushToggle
                  vapidPublicKey={env.vapidPublicKey}
                  compact
                  label="On this phone"
                />
              </li>
            </ul>
          </section>
        )}

        {hours && <ClosuresSection closures={hours.closures} today={today} />}

        {isOwner && hours && (
          <>
            <section>
              <h2 className="px-1 section-title">Opening hours</h2>
              <p className="mt-1 px-1 text-sm text-muted">
                Check-ins are refused outside these.
              </p>
              <ul className="mt-3 list-card">
                {WEEK.map((day) => (
                  <li key={day} className="list-row">
                    <Row
                      title={DAY_NAMES[day]}
                      detail={daySummary(hours.weekly[day])}
                    >
                      <DayHoursForm
                        day={day}
                        batches={splitBatches(hours.weekly[day])}
                      />
                    </Row>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h2 className="px-1 section-title">Plans</h2>
              <p className="mt-1 px-1 text-sm text-muted">
                How many months one payment can cover.
              </p>
              <ul className="mt-3 list-card">
                {plans.map((plan) => (
                  <li key={plan.id} className="list-row">
                    <Row
                      title={plan.name}
                      detail={`${plan.durationMonths} ${plan.durationMonths === 1 ? "month" : "months"}`}
                      badge={plan.isActive ? undefined : "Not offered"}
                    >
                      <ActionForm
                        action={savePlan}
                        submitLabel="Save"
                        success="Saved."
                        className="max-w-lg space-y-4"
                      >
                        <input type="hidden" name="planId" value={plan.id} />
                        <PlanFields
                          name={plan.name}
                          months={plan.durationMonths}
                        />
                        <Checkbox
                          name="isActive"
                          label="Offered"
                          defaultChecked={plan.isActive}
                        />
                      </ActionForm>
                    </Row>
                  </li>
                ))}
                <AddRow label="Add a plan">
                  <ActionForm
                    action={savePlan}
                    submitLabel="Add plan"
                    pendingLabel="Adding…"
                    success="Plan added."
                    className="max-w-lg space-y-4"
                  >
                    <input type="hidden" name="planId" value="" />
                    <PlanFields name="" months={1} />
                  </ActionForm>
                </AddRow>
              </ul>
            </section>

            {prices && <PriceListsSection data={prices} plans={plans} />}
          </>
        )}

        {/* Each row keeps its own check: the owner's setup, and the crowd
            meter for whoever may change check-in settings. */}
        {hours && (isOwner || canCrowd) && (
          <section>
            <h2 className="px-1 section-title">Members</h2>
            <p className="mt-1 px-1 text-sm text-muted">
              What members see, and when one goes quiet.
            </p>
            <ul className="mt-3 list-card">
              {isOwner && prices && (
                <UpiRow upiId={prices.upiId} upiName={prices.upiName} />
              )}
              {canCrowd && (
                <li className="list-row">
                  <Row title="Crowd meter" detail={crowdSummary(hours.crowd)}>
                    <CrowdForm crowd={hours.crowd} />
                  </Row>
                </li>
              )}
              {isOwner && (
                <li className="list-row">
                  <Row
                    title="Gone quiet"
                    detail={`After ${quietDays} days with no visit or payment`}
                  >
                    <ActionForm
                      action={saveGoneQuietDays}
                      submitLabel="Save"
                      success="Saved."
                      className="max-w-lg space-y-4"
                    >
                      <Field label="Days with no visit or payment">
                        <input
                          name="days"
                          type="number"
                          min={7}
                          max={180}
                          required
                          defaultValue={quietDays}
                          className={inputClass}
                        />
                      </Field>
                    </ActionForm>
                  </Row>
                </li>
              )}
            </ul>
          </section>
        )}

        {history && <HistorySection history={history} today={today} />}
      </div>
    </div>
  );
}

/**
 * Closures in one list: today's and later ones, each opening to its remove
 * button, and a Close gym row that opens the form for a new one.
 */
function ClosuresSection({
  closures,
  today,
}: {
  closures: ClosureRow[];
  today: string;
}) {
  return (
    <section>
      <h2 className="px-1 section-title">Closures</h2>
      <p className="mt-1 px-1 text-sm text-muted">
        Days the gym shuts. Members see them in their app.
      </p>
      <ul className="mt-3 list-card">
        {closures
          .filter((closure) => closure.date >= today)
          .map((closure) => (
            <ClosureItem key={closure.id} closure={closure} today={today} />
          ))}
        <AddRow label="Close gym" icon="power">
          <ActionForm
            action={saveClosure}
            submitLabel="Close gym"
            className="max-w-lg space-y-4"
          >
            <Field label="Day">
              <input
                name="date"
                type="date"
                required
                min={today}
                defaultValue={today}
                className={inputClass}
              />
            </Field>
            <fieldset>
              <legend className="text-sm font-medium">Closed for</legend>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {CLOSE_PARTS.map(({ value, label }) => (
                  <label
                    key={value}
                    className="flex min-h-12 cursor-pointer items-center justify-center rounded-control bg-white text-sm font-medium ring-1 ring-line transition-colors has-checked:bg-ink has-checked:text-white has-checked:ring-ink"
                  >
                    <input
                      type="radio"
                      name="part"
                      value={value}
                      defaultChecked={value === "day"}
                      className="sr-only"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <Field label="Reason" hint="Optional. Members see it.">
              <input name="reason" maxLength={80} className={inputClass} />
            </Field>
          </ActionForm>
        </AddRow>
      </ul>
    </section>
  );
}

/**
 * The yearly close: when it runs, and the totals it kept from the years it
 * cleared out (see supabase/migrations/*_year_close.sql).
 */
function HistorySection({
  history,
  today,
}: {
  history: ClosedHistory;
  today: string;
}) {
  const next = nextYearClose(today);
  return (
    <section>
      <h2 className="px-1 section-title">History</h2>
      <p className="mt-1 px-1 text-sm text-muted">
        Older records become yearly totals every 1 April.
      </p>
      <ul className="mt-3 list-card">
        <li className="list-row">
          <Row title="Yearly clean-up" detail={`Next ${formatDate(next.on)}`}>
            <p className="text-sm">
              Every 1 April, records before the previous 1 April are added into
              yearly totals, then removed. Balances and due dates don&apos;t
              change.
            </p>
            <p className="mt-3 text-sm text-muted">
              On {formatDate(next.on)}: records before {formatDate(next.cutoff)}
              .{" "}
              {history.closedBefore
                ? `Already cleared: everything before ${formatDate(history.closedBefore)}.`
                : "Nothing cleared yet."}{" "}
              A full copy is saved first as CSV files (Supabase → Storage →
              archives).
            </p>
          </Row>
        </li>
        {history.years.map((year) => (
          <li key={year.label} className="min-h-16 list-row py-3">
            <span className="block font-medium">{year.label}</span>
            <span className="line-clamp-2 block text-sm text-muted">
              {formatPaise(year.collectedPaise)} collected ·{" "}
              {year.payments.toLocaleString("en-IN")} payments ·{" "}
              {year.joined.toLocaleString("en-IN")} joined ·{" "}
              {year.checkIns.toLocaleString("en-IN")} check-ins
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlanFields({ name, months }: { name: string; months: number }) {
  return (
    <div className="grid grid-cols-[2fr_1fr] gap-3">
      <Field label="Name">
        <input
          name="name"
          required
          maxLength={60}
          defaultValue={name}
          placeholder="Monthly"
          className={inputClass}
        />
      </Field>
      <Field label="Months">
        <input
          name="durationMonths"
          type="number"
          min={1}
          max={24}
          required
          defaultValue={months}
          className={inputClass}
        />
      </Field>
    </div>
  );
}

/** Monday first, the way the gym writes its week. */
const WEEK: DayKey[] = [...DAY_KEYS.slice(1), DAY_KEYS[0]];

const DAY_NAMES: Record<DayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const CLOSE_PARTS = [
  { value: "day", label: "All day" },
  { value: "morning", label: "Morning" },
  { value: "evening", label: "Evening" },
] as const;

function daySummary(openings: TimeRange[]): string {
  return openings.length ? openings.map(rangeLabel).join(" · ") : "Closed";
}

function crowdSummary(crowd: CrowdSettings): string {
  const comfortable = crowd.comfortableCapacity;
  return `Comfortable crowd ${comfortable} · busy over ${Math.round(comfortable * 0.7)}`;
}

/** Members see only the level and the bar, never a number. */
function CrowdForm({ crowd }: { crowd: CrowdSettings }) {
  const number = (
    name: string,
    label: string,
    value: number,
    min: number,
    max: number,
    step = 1,
    hint?: string,
  ) => (
    <Field label={label} hint={hint}>
      <input
        name={name}
        type="number"
        min={min}
        max={max}
        step={step}
        required
        defaultValue={value}
        className={inputClass}
      />
    </Field>
  );
  return (
    <ActionForm
      action={saveCrowdSettings}
      submitLabel="Save"
      success="Saved."
      className="max-w-lg space-y-4"
    >
      <CrowdZones
        share={0}
        capacity={crowd.comfortableCapacity}
        label={`Quiet under ${Math.round(crowd.comfortableCapacity * 0.3)} people, busy over ${Math.round(crowd.comfortableCapacity * 0.7)}`}
      />
      <div className="grid grid-cols-2 items-start gap-3">
        {number(
          "capacity",
          "Comfortable crowd",
          crowd.comfortableCapacity,
          1,
          1000,
        )}
        {number(
          "multiplier",
          "Missed scans (×)",
          crowd.calibrationMultiplier,
          0.5,
          5,
          0.05,
          "Above 1 if some don't scan in.",
        )}
      </div>
      <FadeCurve
        full={crowd.fullMinutes}
        gone={crowd.goneMinutes}
        className="max-w-xs"
      />
      {/* Bottom-aligned: on a narrow phone one label may wrap. */}
      <div className="grid grid-cols-2 items-end gap-3">
        {number(
          "fullMinutes",
          "Counts fully for (min)",
          crowd.fullMinutes,
          5,
          235,
        )}
        {number(
          "goneMinutes",
          "Stops counting at (min)",
          crowd.goneMinutes,
          10,
          240,
        )}
      </div>
    </ActionForm>
  );
}

/**
 * One weekday's morning and evening batch, each of which can be off. A
 * batch that's off shows its times dimmed.
 */
function DayHoursForm({ day, batches }: { day: DayKey; batches: Batches }) {
  const batch = (
    key: "morning" | "evening",
    name: string,
    fallback: TimeRange,
  ) => {
    const range = batches[key] ?? fallback;
    return (
      <fieldset className="group/batch space-y-2">
        <Checkbox
          name={`${key}On`}
          label={`${name} batch`}
          defaultChecked={batches[key] !== null}
        />
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 opacity-40 transition-opacity group-has-checked/batch:opacity-100">
          <input
            name={`${key}Open`}
            type="time"
            aria-label={`${name} opens`}
            defaultValue={range.open}
            className={`${inputBase} min-w-0 px-3!`}
          />
          <span className="text-sm text-muted">to</span>
          <input
            name={`${key}Close`}
            type="time"
            aria-label={`${name} closes`}
            defaultValue={range.close}
            className={`${inputBase} min-w-0 px-3!`}
          />
        </div>
      </fieldset>
    );
  };
  return (
    <ActionForm
      action={saveDayHours}
      submitLabel="Save"
      className="max-w-lg space-y-4"
    >
      <input type="hidden" name="day" value={day} />
      {batch("morning", "Morning", { open: "05:00", close: "10:00" })}
      {batch("evening", "Evening", { open: "16:00", close: "22:00" })}
    </ActionForm>
  );
}

/** An upcoming closure: opens to the button that reopens the gym that day. */
function ClosureItem({
  closure,
  today,
}: {
  closure: ClosureRow;
  today: string;
}) {
  const what = closure.hours
    ? `Open only ${closure.hours.map(rangeLabel).join(" · ")}`
    : "Closed all day";
  return (
    <li className="list-row">
      <Row
        title={closure.date === today ? "Today" : dayLabel(closure.date)}
        detail={[what, closure.reason].filter(Boolean).join(" · ")}
      >
        <ActionForm
          action={deleteClosure}
          variant="outline-dark"
          submitLabel={
            closure.date === today ? "Reopen today" : "Remove this closure"
          }
          className="[&>div]:mt-0"
        >
          <input type="hidden" name="closureId" value={closure.id} />
        </ActionForm>
      </Row>
    </li>
  );
}
