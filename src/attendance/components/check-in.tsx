"use client";

import Link from "@/components/ui/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { CheckInResult } from "@/attendance/types";
import { codeFromScan } from "@/attendance/code";
import { QrScanner } from "@/attendance/components/qr-scanner";
import { NavIconSvg } from "@/components/nav/nav-icons";
import type { ActionResult } from "@/auth/action-result";
import { useAfterSave } from "@/components/ui/after-save";
import { Button } from "@/components/ui/button";
import { formatPaise } from "@/lib/money";
import { retryOnThrow } from "@/lib/retry";

type Outcome = ActionResult<CheckInResult> | null;

const unreachable =
  "Couldn't reach the gym's server. Scan again in a moment, or ask the front desk to mark you in.";

/**
 * Member check-in. Opened from a desk QR the code is already in the link and
 * goes straight off; opened from the app the camera is already on, so the
 * QR button in the nav is one tap to scanning. iPhones open
 * camera-scanned links in Safari, outside the installed app, which is why
 * the in-app scanner exists.
 */
export function CheckIn({
  initialCode,
  checkIn,
  onCancel,
}: {
  initialCode: string | null;
  checkIn: (input: { code: string }) => Promise<ActionResult<CheckInResult>>;
  /** Where Cancel goes from the first scan; without it, Cancel just stops. */
  onCancel?: () => void;
}) {
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [scanning, setScanning] = useState(!initialCode);
  const [pending, startTransition] = useTransition();
  const sentInitial = useRef(false);
  const afterSave = useAfterSave();

  const send = useCallback(
    (code: string) => {
      setScanning(false);
      startTransition(async () => {
        // When many members scan at once the server can turn a request away
        // (503). A check-in is safe to send again, since the database ignores
        // a second one the same day, so try twice more before giving up.
        try {
          const outcome = await retryOnThrow(
            () => checkIn({ code }),
            [1000, 3000],
          );
          setOutcome(outcome);
          if (outcome.ok) afterSave();
        } catch {
          setOutcome({ ok: false, error: unreachable });
        }
      });
    },
    [checkIn, afterSave],
  );

  useEffect(() => {
    if (!initialCode || sentInitial.current) return;
    sentInitial.current = true;
    send(initialCode);
  }, [initialCode, send]);

  const onScan = useCallback(
    (text: string) => {
      const code = codeFromScan(text, window.location.origin);
      if (code) send(code);
      return code !== null;
    },
    [send],
  );

  if (pending) {
    return (
      <div role="status" className="card p-6 text-center">
        <NavIconSvg
          icon="qr"
          className="mx-auto size-8 motion-safe:animate-pulse"
        />
        <p className="mt-3 text-lg font-semibold">Checking you in…</p>
      </div>
    );
  }

  if (outcome?.ok) {
    const { status, firstName, owedPaise } = outcome.data;
    return (
      <div role="status" className="space-y-6">
        <div className="card-dark p-6 sm:p-7">
          <p className="page-title">
            {status === "checked_in" ? "You're in" : "Already in"}
          </p>
          <p className="mt-2 text-lg text-mist">
            {status === "checked_in"
              ? `Have a good session, ${firstName}.`
              : `You checked in earlier today, ${firstName}. Once a day is all it takes.`}
          </p>
        </div>
        {owedPaise > 0 && (
          <Link
            href="/app"
            className="flex min-h-16 items-center gap-3 card px-5 py-3"
          >
            <span className="min-w-0 flex-1">
              <span className="block font-medium">
                {formatPaise(owedPaise)} due
              </span>
              <span className="block text-sm text-muted">See how to pay</span>
            </span>
            <NavIconSvg
              icon="chevronRight"
              className="size-5 shrink-0 text-muted"
            />
          </Link>
        )}
        <Link href="/app" className="btn-chip min-h-12 w-full">
          Done
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {outcome && !outcome.ok && (
        <div role="alert" className="card p-5 sm:p-6">
          <p className="text-lg font-semibold">Not checked in</p>
          <p className="mt-1 text-muted">{outcome.error}</p>
        </div>
      )}
      {scanning ? (
        <>
          <QrScanner onScan={onScan} />
          <Button
            variant="outline-dark"
            className="w-full sm:w-auto"
            onClick={() =>
              onCancel && !outcome ? onCancel() : setScanning(false)
            }
          >
            Cancel
          </Button>
        </>
      ) : (
        <Button onClick={() => setScanning(true)} className="w-full sm:w-auto">
          {outcome ? "Scan again" : "Scan the desk QR"}
        </Button>
      )}
    </div>
  );
}
