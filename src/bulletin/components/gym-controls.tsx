// The owner's and managers' Home control for notices to members: a row
// that opens a dialog. Every control says in words what it does. Closing
// the gym lives in Settings.
import { useState } from "react";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { ActionForm } from "@/components/ui/action-form";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, inputClass } from "@/components/ui/field";
import { formatShortDate, todayAtGym } from "@/lib/dates";
import {
  deleteAnnouncement,
  pinAnnouncement,
  saveAnnouncement,
} from "@/bulletin/actions";
import type { AnnouncementRow, TodayControls } from "@/bulletin/queries";

/**
 * Notices on Home: one row saying how many are showing, opening a dialog
 * that lists those first (tap one to edit, pin or remove it), then a form
 * to post a new one.
 */
export function Notices({
  controls,
  className = "",
}: {
  controls: TodayControls;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const live = controls.announcements.length;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex min-h-16 w-full items-center gap-3 card px-5 py-3 text-left transition-colors hover:bg-canvas/50 sm:px-6 ${className}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block font-medium">Notices for members</span>
          <span className="block truncate text-sm text-muted">
            {live > 0 ? `${live} showing in the members' app` : "None showing"}
          </span>
        </span>
        <NavIconSvg
          icon="chevronRight"
          className="size-5 shrink-0 text-muted"
        />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Notices">
        {/* Mounted only while open, so the forms start fresh each time. */}
        {open && (
          <>
            {live > 0 && (
              <section aria-label="Showing now" className="mb-6">
                <h3 className="text-sm font-medium text-muted">
                  Showing now · {live}
                </h3>
                <ul className="mt-1 divide-y divide-line border-y border-line">
                  {controls.announcements.map((notice) => (
                    <NoticeRow
                      key={notice.id}
                      notice={notice}
                      today={controls.today}
                    />
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h3 className="font-semibold tracking-tight">Post a notice</h3>
              <NoticeForm today={controls.today} />
            </section>
          </>
        )}
      </Dialog>
    </>
  );
}

/** New notice, or an existing one when `notice` is given. */
function NoticeForm({
  today,
  notice,
}: {
  today: string;
  notice?: AnnouncementRow;
}) {
  const expiresOn = notice?.expiresAt ? todayAtGym(notice.expiresAt) : "";
  return (
    <ActionForm
      action={saveAnnouncement}
      submitLabel={notice ? "Save" : "Post notice"}
      pendingLabel={notice ? "Saving…" : "Posting…"}
      className="mt-4 space-y-4"
    >
      {notice && (
        <input type="hidden" name="announcementId" value={notice.id} />
      )}
      <Field label="Heading" hint="Shown as the notification's title.">
        <input
          name="title"
          required
          maxLength={120}
          defaultValue={notice?.title}
          className={`${inputClass} font-semibold`}
        />
      </Field>
      <Field label="Notice" hint="Optional. Phones show the first line or two.">
        <textarea
          name="body"
          rows={4}
          maxLength={2000}
          defaultValue={notice?.body}
          className={`${inputClass} py-3`}
        />
      </Field>
      <Field label="Last day it shows" hint="Leave empty to keep it up.">
        <input
          type="date"
          name="expiresOn"
          min={today}
          defaultValue={expiresOn}
          className={inputClass}
        />
      </Field>
      <Checkbox
        name="pinned"
        label="Pin to the top"
        defaultChecked={notice?.pinned}
      />
      {!notice && (
        <p className="text-sm text-muted">
          Members with notifications on get it on their phones.
        </p>
      )}
    </ActionForm>
  );
}

function NoticeRow({
  notice,
  today,
}: {
  notice: AnnouncementRow;
  today: string;
}) {
  const lastDay = notice.expiresAt
    ? formatShortDate(todayAtGym(notice.expiresAt), today)
    : null;
  // "Pinned · until 9 Dec", "Until 9 Dec", else the notice's first line.
  const detail = notice.pinned
    ? lastDay
      ? `Pinned · until ${lastDay}`
      : "Pinned"
    : lastDay
      ? `Until ${lastDay}`
      : (notice.body?.split("\n").find((line) => line.trim()) ?? null);
  return (
    <li>
      <details name="notice-row" className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-3 select-none [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              {notice.pinned && (
                <NavIconSvg icon="pin" className="size-4 shrink-0" />
              )}
              <span className="truncate font-medium">{notice.title}</span>
            </span>
            {detail && (
              <span className="block truncate text-sm text-muted">
                {detail}
              </span>
            )}
          </span>
          <NavIconSvg
            icon="chevronDown"
            className="size-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180"
          />
        </summary>
        <div className="details-body pb-5">
          <NoticeForm today={today} notice={notice} />
          <div className="mt-5 space-y-3 border-t border-line pt-4">
            <ActionForm
              action={pinAnnouncement}
              submitLabel={notice.pinned ? "Unpin" : "Pin to the top"}
              variant="outline-dark"
              className="[&_button]:w-full [&>div]:mt-0"
            >
              <input type="hidden" name="announcementId" value={notice.id} />
              <input
                type="hidden"
                name="pinned"
                value={String(!notice.pinned)}
              />
            </ActionForm>
            <ActionForm
              action={deleteAnnouncement}
              submitLabel="Remove notice"
              pendingLabel="Removing…"
              variant="outline-dark"
              className="[&_button]:w-full [&>div]:mt-0"
            >
              <input type="hidden" name="announcementId" value={notice.id} />
            </ActionForm>
          </div>
        </div>
      </details>
    </li>
  );
}
