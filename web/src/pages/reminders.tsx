// Mirrors src/app/app/reminders/page.tsx. Every row is the same shape: a
// name over a short muted line, and one labelled control on the right, so
// long names or amounts never push the control off the row.
import { useEffect, useState } from "react";
import Link from "@/components/ui/link";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { Button } from "@/components/ui/button";
import { formatDateTime, formatShortDate, type IsoDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import { OverdueQueue } from "@/notifications/components/overdue-queue";
import { WhatsAppButton } from "@/notifications/components/whatsapp-button";
import {
  channelLabels,
  reminderSummary,
  stageLabels,
  statusLabels,
} from "@/notifications/message";
import type { DueReminder } from "@/notifications/schedule";
import {
  getReminderQueue,
  listNotificationLog,
  type LogEntry,
  type QueueItem,
  type ReminderQueue,
} from "../data/reminders";
import { refreshData } from "../data/refresh";
import { Loaded, useLoad, useTitle } from "../data/use-load";
import { sendRemindersNow } from "../actions/notifications";
import { env } from "../lib/env";

// Which automatic channels the reminder job has keys for (set at build time
// from the same settings the Edge Function uses).
const pushOn = !!env.vapidPublicKey;
const emailOn = !!env.emailReminders;

/** One plain sentence on what goes out by itself. */
function automaticNote(): string {
  if (pushOn && emailOn)
    return "Sent automatically each morning by app notification and email.";
  if (pushOn)
    return "Sent automatically each morning by app notification · email not set up.";
  if (emailOn)
    return "Sent automatically each morning by email · app notifications not set up.";
  return "Automatic reminders aren't set up yet.";
}

export function RemindersPage() {
  useTitle("Reminders");
  const state = useLoad(
    async () => {
      const [queue, log] = await Promise.all([
        getReminderQueue(),
        listNotificationLog(),
      ]);
      return { queue, log };
    },
    [],
    "reminders",
  );
  return (
    <div className="space-y-6">
      <header className="page-header">
        <h1 className="page-title">Reminders</h1>
        <p className="mt-1 text-sm text-muted">{automaticNote()}</p>
      </header>
      <div className="max-w-3xl">
        <Loaded state={state}>{(data) => <RemindersView {...data} />}</Loaded>
      </div>
    </div>
  );
}

/** How many history entries show before "See all". */
const logPreview = 8;

function RemindersView({
  queue,
  log,
}: {
  queue: ReminderQueue;
  log: LogEntry[];
}) {
  const [allLog, setAllLog] = useState(false);
  // While "WhatsApp all overdue" steps through people, the list under it
  // would offer a second way to send to the same person, so it steps aside.
  const [running, setRunning] = useState(false);
  const overdueToSend = queue.items.filter(
    (item) => item.reminder.stage === "overdue" && !item.whatsAppSentAt,
  );
  const shownLog = allLog ? log : log.slice(0, logPreview);
  const { noConsent, muted } = queue.heldBack;
  const heldBackNote = [
    noConsent > 0 && `${noConsent} more owe but have reminders switched off`,
    muted > 0 &&
      (noConsent > 0 ? `${muted} muted` : `${muted} more owe but are muted`),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <SectionHeading title="To remind" count={queue.items.length} />
        {!running && queue.items.length > 0 && (
          <SendAll count={queue.items.length} />
        )}
        <OverdueQueue
          entries={overdueToSend.map((item) => ({
            membershipId: item.membershipId,
            fullName: item.fullName,
            memberCode: item.memberCode,
            summary: `${stageLabels[item.reminder.stage]} · ${shortSummary(item.reminder, queue.today)}`,
            whatsAppLink: item.whatsAppLink,
          }))}
          onRunningChange={setRunning}
        />
        {running ? null : queue.items.length === 0 ? (
          <p className="rounded-card bg-white p-6 text-center text-muted shadow-card">
            All clear
          </p>
        ) : (
          <ul className="list-card">
            {queue.items.map((item) => (
              <QueueRow
                key={item.membershipId}
                item={item}
                today={queue.today}
              />
            ))}
          </ul>
        )}
        {heldBackNote && (
          <p className="px-1 text-sm text-muted">{heldBackNote}</p>
        )}
      </section>

      <section className="space-y-3">
        <SectionHeading title="History" count={log.length}>
          {log.length > logPreview && (
            <button
              type="button"
              onClick={() => setAllLog((value) => !value)}
              className="min-h-11 text-sm font-medium text-muted underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink"
            >
              {allLog ? "Show fewer" : `See all ${log.length}`}
            </button>
          )}
        </SectionHeading>
        {log.length === 0 ? (
          <p className="rounded-card bg-white p-6 text-center text-muted shadow-card">
            Nothing yet
          </p>
        ) : (
          <ol className="list-card">
            {shownLog.map((entry) => (
              <LogRow key={entry.id} entry={entry} />
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

type SendState =
  | { step: "closed" }
  | { step: "confirm" }
  | { step: "sending" }
  | { step: "done"; ok: boolean; message: string };

/**
 * Sends the app notification and email now to everyone listed under "To
 * remind". The button opens a confirm in its place; the answer replaces the
 * confirm. The job never sends the same reminder twice, so a second press
 * only reaches members added since.
 */
function SendAll({ count }: { count: number }) {
  const [state, setState] = useState<SendState>({ step: "closed" });
  const canSend = pushOn || emailOn;
  const channels =
    pushOn && emailOn ? "app & email" : pushOn ? "app" : emailOn ? "email" : "";

  useEffect(() => {
    if (state.step === "closed" || state.step === "sending") return;
    const close = (event: KeyboardEvent) =>
      event.key === "Escape" && setState({ step: "closed" });
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [state.step]);

  async function send() {
    setState({ step: "sending" });
    const result = await sendRemindersNow({});
    setState(
      result.ok
        ? { step: "done", ok: true, message: result.data.message }
        : { step: "done", ok: false, message: result.error },
    );
    if (result.ok) refreshData();
  }

  if (state.step === "closed") {
    return (
      <div>
        <Button
          variant="dark"
          disabled={!canSend}
          aria-expanded={false}
          onClick={() => setState({ step: "confirm" })}
          className="w-full sm:w-auto"
        >
          <NavIconSvg icon="reminders" className="size-5" />
          {canSend
            ? `Send ${channels} reminders · ${count}`
            : `Send reminders · ${count}`}
        </Button>
        {!canSend && (
          <p className="mt-2 px-1 text-sm text-muted">
            App notifications and email aren&apos;t set up.
          </p>
        )}
      </div>
    );
  }

  if (state.step === "done") {
    return (
      <div role="status" className="card p-5">
        <p className={state.ok ? "" : "font-medium"}>{state.message}</p>
        <button
          type="button"
          onClick={() => setState({ step: "closed" })}
          className="mt-4 btn-chip w-full sm:w-auto"
        >
          Close
        </button>
      </div>
    );
  }

  return (
    <div role="dialog" aria-label="Send reminders" className="card p-5">
      <p className="font-semibold">
        Remind {count === 1 ? "1 member" : `all ${count}`}?
      </p>
      <p className="mt-1 text-sm text-muted">
        Sends the {pushOn ? "app notification" : ""}
        {pushOn && emailOn ? " and " : ""}
        {emailOn ? "email" : ""} to everyone under To remind. Nobody gets the
        same reminder twice.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:flex sm:justify-end">
        <Button
          variant="outline-dark"
          disabled={state.step === "sending"}
          onClick={() => setState({ step: "closed" })}
        >
          Cancel
        </Button>
        <Button
          variant="dark"
          disabled={state.step === "sending"}
          onClick={send}
        >
          {state.step === "sending" ? "Sending…" : "Send"}
        </Button>
      </div>
    </div>
  );
}

function SectionHeading({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 px-1">
      <h2 className="flex items-center gap-2 section-title">
        {title}
        <span className="rounded-badge bg-white px-2 py-0.5 text-sm font-medium text-muted tabular-nums ring-1 ring-line">
          {count}
        </span>
      </h2>
      {children}
    </div>
  );
}

/** "₹600 · since 2 Nov", "₹600 · today", "₹600 · 21 Nov". */
function shortSummary(reminder: DueReminder, today: IsoDate): string {
  const amount = formatPaise(reminder.amountPaise);
  switch (reminder.stage) {
    case "overdue":
      return `${amount} · since ${formatShortDate(reminder.unpaidSince, today)}`;
    case "due_today":
      return `${amount} · today`;
    case "due_soon":
      return `${amount} · ${formatShortDate(reminder.dueOn, today)}`;
  }
}

/**
 * The date part of a row's line, so it fits a phone: " · since 2 Nov",
 * " · 21 Nov", or nothing for today (the stage already says it). The
 * amount is on the member page and in the row's tooltip.
 */
function whenText(reminder: DueReminder, today: IsoDate): string {
  switch (reminder.stage) {
    case "overdue":
      return ` · since ${formatShortDate(reminder.unpaidSince, today)}`;
    case "due_today":
      return "";
    case "due_soon":
      return ` · ${formatShortDate(reminder.dueOn, today)}`;
  }
}

/** "App notification sent", "Email failed": what went out by itself. */
function automaticNotes(item: QueueItem): string | null {
  const seen = new Set<string>();
  const notes = item.sent
    .filter((sent) => sent.channel !== "whatsapp")
    .filter((sent) => !seen.has(sent.channel) && seen.add(sent.channel))
    .map(
      (sent) =>
        `${channelLabels[sent.channel]} ${statusLabels[sent.status].toLowerCase()}`,
    );
  return notes.length > 0 ? notes.join(" · ") : null;
}

function QueueRow({ item, today }: { item: QueueItem; today: IsoDate }) {
  const autoNote = automaticNotes(item);
  return (
    <li className="flex min-h-16 items-center gap-3 list-row py-3">
      <div className="min-w-0 flex-1">
        <Link
          href={`/app/members/${item.memberId}`}
          className="block truncate font-medium hover:underline hover:underline-offset-4"
        >
          {item.fullName}
        </Link>
        <p
          className="truncate text-sm text-muted"
          title={reminderSummary(item.reminder)}
        >
          <strong className="font-medium text-ink">
            {stageLabels[item.reminder.stage]}
          </strong>
          {whenText(item.reminder, today)}
        </p>
        {autoNote && <p className="text-sm text-muted">{autoNote}</p>}
      </div>
      {item.whatsAppSentAt ? (
        <span
          title={`WhatsApp sent ${formatDateTime(item.whatsAppSentAt)}`}
          className="flex h-11 shrink-0 items-center gap-1 rounded-control bg-canvas px-3 text-xs font-medium text-muted"
        >
          <NavIconSvg icon="check" className="size-4" />
          Sent
        </span>
      ) : (
        <WhatsAppButton
          href={item.whatsAppLink}
          membershipId={item.membershipId}
          label={`WhatsApp ${item.fullName}`}
          compact
        />
      )}
    </li>
  );
}

function LogRow({ entry }: { entry: LogEntry }) {
  const failed = entry.status === "failed";
  const rest = [
    channelLabels[entry.channel],
    formatDateTime(entry.at),
    entry.sentBy ? `by ${entry.sentBy}` : "automatic",
  ].join(" · ");
  return (
    <li className="list-row">
      <Link
        href={`/app/members/${entry.memberId}`}
        className="-mx-5 flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-canvas/50 sm:-mx-6 sm:px-6"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{entry.fullName}</span>
          <span
            className="block truncate text-sm text-muted"
            title={`${statusLabels[entry.status]} · ${rest}`}
          >
            {failed ? (
              <strong className="font-medium text-ink">
                {statusLabels[entry.status]}
              </strong>
            ) : (
              statusLabels[entry.status]
            )}{" "}
            · {rest}
          </span>
          {failed && entry.error && (
            <span className="block text-sm text-muted">{entry.error}</span>
          )}
        </span>
        <span className="shrink-0 text-sm font-semibold tabular-nums">
          {formatPaise(entry.amountPaise)}
        </span>
      </Link>
    </li>
  );
}
