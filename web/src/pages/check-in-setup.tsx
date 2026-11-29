// Mirrors src/app/app/attendance/setup/page.tsx.
import { useEffect, useState } from "react";
import { checkInUrl } from "@/attendance/code";
import { DeskLinkPanel } from "@/attendance/components/desk-link-panel";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { ActionForm } from "@/components/ui/action-form";
import { BackLink } from "@/components/ui/back-link";
import { Row } from "@/components/ui/setting-row";
import { formatDateTime } from "@/lib/dates";
import { QrCode } from "@/members/components/qr-code";
import {
  createDeskDisplay,
  regeneratePrintedCode,
  revokeDeskDisplay,
  setPrintedQr,
} from "../actions/attendance";
import { useViewer, viewerCan } from "../auth/viewer";
import { getCheckInSetup, type CheckInSetup } from "../data/attendance";
import { Loaded, useLoad, useTitle } from "../data/use-load";
import { env } from "../lib/env";
import { printedQrFile, saveFile } from "../lib/save-file";

export function CheckInSetupPage() {
  useTitle("Check-in QR");
  useEffect(() => {
    // The printed code is on this page; keep it out of any Referer header.
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.append(meta);
    return () => meta.remove();
  }, []);
  const state = useLoad(() => getCheckInSetup(), []);
  return (
    <Loaded state={state}>{(setup) => <SetupView setup={setup} />}</Loaded>
  );
}

/** Lists inside a setup card sit flat in a hairline frame, not a second card. */
const flatLists =
  "[&_.list-card]:rounded-tile [&_.list-card]:shadow-none [&_.list-card]:ring-1 [&_.list-card]:ring-line";

/** Only one row on this page opens at a time. */
const group = "checkin-row";

function SetupView({ setup }: { setup: CheckInSetup }) {
  const viewer = useViewer();
  const isOwner = viewerCan(viewer, "checkin.settings");
  const printedUrl = checkInUrl(setup.printedCode, env.siteUrl);
  const [saved, setSaved] = useState(false);
  const screens = setup.displays.length;

  return (
    <div>
      <header className="page-header">
        <BackLink href="/app/attendance" label="Attendance" className="mb-1" />
        <h1 className="page-title">Check-in QR</h1>
      </header>

      <div className="mt-2 grid items-start gap-4 lg:grid-cols-2">
        {/* Printed QR */}
        <section className={`min-w-0 card p-5 sm:p-6 ${flatLists}`}>
          <CardHeader
            icon="qr"
            title="Printed QR"
            on={setup.printedQrEnabled}
            status={setup.printedQrEnabled ? "On" : "Off"}
          />

          {setup.printedQrEnabled ? (
            <>
              <div className="mt-5 flex justify-center rounded-tile bg-canvas p-5 sm:p-6">
                <QrCode
                  value={printedUrl}
                  label="Printed check-in QR code"
                  className="block aspect-square w-full max-w-60 rounded-control shadow-card"
                />
              </div>

              {/* Built right here on tap: a link with `download` would save
                  the app's empty page instead of the PDF. */}
              <button
                type="button"
                className="mt-4 btn-dark w-full"
                onClick={() => {
                  saveFile(printedQrFile(setup.printedCode));
                  setSaved(true);
                }}
              >
                <NavIconSvg icon="download" className="size-[1.1rem]" />
                Download PDF to print
              </button>
              {saved && (
                <p
                  role="status"
                  className="mt-3 text-center text-sm text-muted"
                >
                  Saved to your phone&apos;s Downloads.
                </p>
              )}

              {isOwner && (
                <ul className="mt-5 list-card">
                  <li className="list-row">
                    <Row
                      title="Replace the code"
                      detail="The printed sheet stops working"
                      group={group}
                    >
                      <p className="text-sm text-muted">
                        Only if the code has got out. Print the new PDF and put
                        it up straight away.
                      </p>
                      <ActionForm
                        action={regeneratePrintedCode}
                        submitLabel="Replace code"
                        pendingLabel="Replacing…"
                        variant="outline-dark"
                        className="mt-4 [&_button]:w-full [&>div]:mt-0"
                      />
                    </Row>
                  </li>
                  <li className="list-row">
                    <Row
                      title="Switch off the printed QR"
                      detail="Then only desk screens work"
                      group={group}
                    >
                      <p className="text-sm text-muted">
                        Scans of the printed sheet are refused until you switch
                        it back on.
                      </p>
                      <ActionForm
                        action={setPrintedQr}
                        submitLabel="Switch off"
                        variant="outline-dark"
                        className="mt-4 [&_button]:w-full [&>div]:mt-0"
                      >
                        <input type="hidden" name="enabled" value="false" />
                      </ActionForm>
                    </Row>
                  </li>
                </ul>
              )}
            </>
          ) : (
            <div className="mt-5 flex flex-col items-center rounded-tile bg-canvas p-5">
              <p className="text-center text-sm text-muted">
                Switched off. The printed sheet doesn&apos;t check anyone in.
              </p>
              {isOwner ? (
                <ActionForm
                  action={setPrintedQr}
                  submitLabel="Switch on"
                  className="mt-4 [&>div]:mt-0 [&>div]:items-center"
                >
                  <input type="hidden" name="enabled" value="true" />
                </ActionForm>
              ) : (
                <p className="mt-2 text-center text-sm text-muted">
                  Only the owner can switch it on.
                </p>
              )}
            </div>
          )}
        </section>

        {/* Desk displays */}
        <section className={`min-w-0 card p-5 sm:p-6 ${flatLists}`}>
          <CardHeader
            icon="checkIn"
            title="Desk displays"
            on={screens > 0}
            status={
              screens === 0
                ? "Off"
                : `${screens} ${screens === 1 ? "screen" : "screens"}`
            }
          />

          {screens > 0 && (
            <ul className="mt-5 list-card">
              {setup.displays.map((display) => (
                <li key={display.id} className="list-row">
                  <Row
                    title={display.label}
                    detail={
                      display.lastSeenAt
                        ? `Last on ${formatDateTime(display.lastSeenAt)}`
                        : "Not opened yet"
                    }
                    group={group}
                  >
                    <p className="text-sm text-muted">
                      This screen goes blank and its link stops working for
                      good. To use it again, add it below and open the new link
                      on it.
                    </p>
                    <ActionForm
                      action={revokeDeskDisplay}
                      submitLabel="Switch off this screen"
                      variant="outline-dark"
                      className="mt-4 [&_button]:w-full [&>div]:mt-0"
                    >
                      <input
                        type="hidden"
                        name="displayId"
                        value={display.id}
                      />
                    </ActionForm>
                  </Row>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 border-t border-line pt-5">
            <DeskLinkPanel createDeskDisplay={createDeskDisplay} />
          </div>
        </section>
      </div>
    </div>
  );
}

function CardHeader({
  icon,
  title,
  on,
  status,
}: {
  icon: "qr" | "checkIn";
  title: string;
  on: boolean;
  status: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-canvas">
        <NavIconSvg icon={icon} className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h2 className="section-title">{title}</h2>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-badge bg-canvas px-2 py-1 text-xs font-medium ${on ? "text-ink" : "text-muted"}`}
          >
            <span
              className={`size-1.5 rounded-full ${on ? "bg-ink" : "bg-current"}`}
            />
            {status}
          </span>
        </div>
      </div>
    </div>
  );
}
