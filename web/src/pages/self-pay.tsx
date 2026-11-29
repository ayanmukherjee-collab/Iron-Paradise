// A member paying from their home screen over UPI (owner's decisions of
// 2026-11-28). They pick how much to pay, their UPI app opens with the gym's
// UPI ID and the amount filled in, and after paying they tell the desk,
// which confirms it once the money shows up in the gym's business app.
import { useState } from "react";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { ActionForm } from "@/components/ui/action-form";
import { Dialog } from "@/components/ui/dialog";
import { Field, inputClass } from "@/components/ui/field";
import { formatDateTime, todayAtGym } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import type { MembershipStatus } from "@/members/billing";
import { QrCode } from "@/members/components/qr-code";
import { isOpen, type Ledger } from "@/payments/ledger";
import {
  monthsText,
  partsText,
  payOptions,
  type PayOption,
  type PlanPrice,
} from "@/payments/pay-options";
import { paymentNote, upiLink } from "@/payments/upi";
import { submitPaymentClaim, withdrawPaymentClaim } from "../actions/self-pay";
import type { PaymentClaim } from "../data/self-pay";

export function SelfPayCard({
  status,
  ledger,
  memberCode,
  prices,
  upi,
  claim,
}: {
  status: MembershipStatus | null;
  ledger: Ledger | null;
  memberCode: string;
  prices: PlanPrice[];
  upi: { id: string; name: string } | null;
  claim: PaymentClaim | null;
}) {
  const [picked, setPicked] = useState<PayOption | null>(null);
  const today = todayAtGym();
  const owedPaise = ledger?.owedPaise ?? 0;
  const owedMonths =
    ledger?.periods.filter((period) => isOpen(period) && period.dueOn <= today)
      .length ?? 0;

  if (status === "free") return null;

  // Removed or frozen members pay at the desk (owner's decision).
  if (status === "inactive" || status === "frozen" || !ledger) {
    return (
      <DeskCard
        title={owedPaise > 0 ? `${formatPaise(owedPaise)} due` : "Paying"}
        detail={
          status === "frozen"
            ? "Your membership is on hold. Pay at the front desk to start again."
            : "Ask at the front desk to rejoin."
        }
      />
    );
  }

  if (claim?.status === "pending") {
    return (
      <section className="card p-5 sm:p-6">
        <p className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-canvas">
            <NavIconSvg icon="clock" className="size-5" />
          </span>
          <span>
            <span className="block text-lg font-semibold tabular-nums">
              {formatPaise(claim.amountPaise)} for {monthsText(claim.months)}
            </span>
            <span className="block text-sm text-muted">
              Waiting for the desk to confirm · sent{" "}
              {formatDateTime(claim.createdAt)}
            </span>
          </span>
        </p>
        <ActionForm
          action={withdrawPaymentClaim}
          submitLabel="I didn't pay, cancel"
          variant="outline-dark"
          className="mt-3"
        >
          <input type="hidden" name="claimId" value={claim.id} />
        </ActionForm>
      </section>
    );
  }

  if (!upi || prices.length === 0) {
    return owedPaise > 0 ? (
      <DeskCard
        title={`${formatPaise(owedPaise)} due`}
        detail="Pay at the front desk"
      />
    ) : null;
  }

  const options = payOptions(owedMonths, prices);

  return (
    <section className="card p-5 sm:p-6">
      {claim?.status === "rejected" && (
        <div className="mb-4 callout text-sm">
          <p>
            The desk couldn&apos;t find your {formatPaise(claim.amountPaise)}{" "}
            payment
            {claim.rejectReason ? `: ${claim.rejectReason}` : "."}
          </p>
          <ActionForm
            action={withdrawPaymentClaim}
            submitLabel="OK"
            variant="outline-dark"
            className="mt-2"
          >
            <input type="hidden" name="claimId" value={claim.id} />
          </ActionForm>
        </div>
      )}
      <p className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-canvas">
          <NavIconSvg icon="rupee" className="size-5" />
        </span>
        <span>
          <span className="block text-lg font-semibold tabular-nums">
            {owedPaise > 0 ? `${formatPaise(owedPaise)} due` : "Pay ahead"}
          </span>
          <span className="block text-sm text-muted">
            {owedPaise > 0
              ? `${monthsText(owedMonths)} to pay. Pay with any UPI app.`
              : "Pay with any UPI app."}
          </span>
        </span>
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <li key={`${option.label}-${option.months}`}>
            <button
              type="button"
              onClick={() => setPicked(option)}
              className={`flex min-h-14 w-full items-center justify-between gap-3 rounded-control px-4 py-2 text-left ring-1 transition-colors ${option.clearsDues && option.months === owedMonths ? "bg-ink text-white ring-ink" : "bg-white ring-line hover:ring-ink/30"}`}
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold">
                  {option.label}
                </span>
                {optionDetail(option) && (
                  <span
                    className={`block text-xs ${option.clearsDues && option.months === owedMonths ? "text-white/70" : "text-muted"}`}
                  >
                    {optionDetail(option)}
                  </span>
                )}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatPaise(option.pricePaise)}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Dialog
        open={picked !== null}
        onClose={() => setPicked(null)}
        title="Pay with UPI"
      >
        {picked && (
          <PaySheet
            option={picked}
            upi={upi}
            memberCode={memberCode}
            onSent={() => setPicked(null)}
          />
        )}
      </Dialog>
    </section>
  );
}

function PaySheet({
  option,
  upi,
  memberCode,
  onSent,
}: {
  option: PayOption;
  upi: { id: string; name: string };
  memberCode: string;
  onSent: () => void;
}) {
  const link = upiLink({
    upiId: upi.id,
    name: upi.name,
    amountPaise: option.pricePaise,
    note: paymentNote(memberCode, option.months),
  });
  return (
    <div className="space-y-5">
      <div>
        <p className="text-3xl font-semibold tabular-nums">
          {formatPaise(option.pricePaise)}
        </p>
        <p className="text-sm text-muted">
          {option.label}
          {option.label !== monthsText(option.months) &&
            ` · ${monthsText(option.months)}`}
          {option.parts.length > 1 && ` (${partsText(option.parts)})`}
        </p>
      </div>

      <a href={link} className="btn-dark flex w-full justify-center px-4">
        Pay with UPI app
      </a>
      <div className="flex items-center gap-4">
        <QrCode
          value={link}
          label={`UPI QR code for ${formatPaise(option.pricePaise)} to ${upi.name || upi.id}`}
          className="size-32 shrink-0 rounded-control ring-1 ring-line"
        />
        <p className="text-sm text-muted">
          On a computer or another phone, scan this with any UPI app. It pays{" "}
          <span className="font-mono text-ink">{upi.id}</span>.
        </p>
      </div>

      <div className="border-t border-line pt-5">
        <h3 className="font-semibold tracking-tight">Paid?</h3>
        <p className="mt-1 text-sm text-muted">
          Tell the desk. Your months count once they see the money.
        </p>
        <ActionForm
          action={submitPaymentClaim}
          submitLabel="I've paid"
          pendingLabel="Sending…"
          className="mt-3 space-y-4"
          onSaved={onSent}
        >
          <input type="hidden" name="months" value={option.months} />
          <input type="hidden" name="amountPaise" value={option.pricePaise} />
          <Field
            label="UPI reference (optional)"
            hint="The 12-digit UTR or transaction ID in your UPI app."
          >
            <input
              name="utr"
              inputMode="numeric"
              maxLength={14}
              autoComplete="off"
              className={inputClass}
            />
          </Field>
        </ActionForm>
      </div>
    </div>
  );
}

function DeskCard({ title, detail }: { title: string; detail: string }) {
  return (
    <p className="flex items-center gap-3 card p-5 sm:p-6">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-canvas">
        <NavIconSvg icon="rupee" className="size-5" />
      </span>
      <span>
        <span className="block text-lg font-semibold tabular-nums">
          {title}
        </span>
        <span className="block text-sm text-muted">{detail}</span>
      </span>
    </p>
  );
}

/**
 * The small line under a pay choice, only when it adds something: the
 * months in all for "Clear dues" or "Dues + 3 months", or roughly what a
 * month comes to on a longer plan, so plans can be compared.
 */
function optionDetail(option: PayOption): string | null {
  if (option.label !== monthsText(option.months)) {
    return option.months > 1
      ? `${monthsText(option.months)} in all`
      : monthsText(option.months);
  }
  if (option.months > 1) {
    const perMonth = Math.round(option.pricePaise / option.months / 100) * 100;
    return `≈ ${formatPaise(perMonth)} a month`;
  }
  return null;
}
