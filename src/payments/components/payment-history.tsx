import { NavIconSvg } from "@/components/nav/nav-icons";
import { ActionForm } from "@/components/ui/action-form";
import { Field, inputClass } from "@/components/ui/field";
import { rowBodyClass, rowSummaryClass } from "@/components/ui/setting-row";
import { Tabs } from "@/components/ui/tabs";
import { formatDateTime, formatShortDate } from "@/lib/dates";
import { formatPaise, paiseToInput } from "@/lib/money";
import { correctPayment, voidPayment } from "@/payments/actions";
import { PaymentFields } from "@/payments/components/payment-fields";
import { methodLabels, skipText } from "@/payments/describe";
import type { PaymentEntry } from "@/payments/queries";

export function PaymentHistory({
  history,
  canVoid,
  today,
  compact = false,
}: {
  history: PaymentEntry[];
  canVoid: boolean;
  today: string;
  /**
   * A member's own list: two lines a payment (amount and how, then when,
   * the receipt and what it paid for), without the staff details.
   */
  compact?: boolean;
}) {
  if (history.length === 0) {
    return <p className="text-muted">No payments recorded yet.</p>;
  }

  if (compact) {
    return (
      <ul className="list-card">
        {history.map((payment) => (
          <li key={payment.id} className="min-h-16 list-row py-3">
            <span
              className={`block font-medium tabular-nums ${payment.void ? "text-muted line-through" : ""}`}
            >
              {formatPaise(payment.amountPaise)} ·{" "}
              {methodLabels[payment.method]}
            </span>
            <span className="block text-sm text-muted">
              Paid {formatShortDate(payment.paidOn, today)}
              {payment.receiptNumber && <> · receipt {payment.receiptNumber}</>}
              {payment.covers && (
                <> · {shortCoverText(payment.covers, today)}</>
              )}
            </span>
            {payment.skips && !payment.void && (
              <span className="block text-sm">
                Skipped {skipText(payment.skips)}, so{" "}
                {payment.skips.months === 1 ? "it isn't" : "they aren't"} owed
              </span>
            )}
            {payment.void && (
              <span className="block text-sm">
                <strong>Voided</strong> {formatDateTime(payment.void.voidedAt)}:{" "}
                {payment.void.reason}
              </span>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <ul className="list-card">
      {history.map((payment) => {
        const lines = <StaffLines payment={payment} today={today} />;
        return (
          <li key={payment.id} className="list-row">
            {canVoid && !payment.void ? (
              // The owner opens a payment to void or correct it.
              <details name="payment-row" className="group -mx-5 sm:-mx-6">
                <summary className={rowSummaryClass}>
                  <span className="min-w-0 flex-1">{lines}</span>
                  <NavIconSvg
                    icon="chevronDown"
                    className="size-5 shrink-0 text-muted transition-transform duration-200 group-open:rotate-180"
                  />
                  <span className="sr-only">Void or correct</span>
                </summary>
                <div className={rowBodyClass}>
                  <p className="text-sm text-muted">
                    Recorded {formatDateTime(payment.recordedAt)}
                    {payment.recordedBy && <> by {payment.recordedBy}</>}
                  </p>
                  <div className="mt-4">
                    <OwnerCorrections payment={payment} today={today} />
                  </div>
                </div>
              </details>
            ) : (
              <div className="min-h-16 py-3">{lines}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * A payment as staff see it, in three short lines: amount and how, when
 * and what it paid for, then the receipt and who took it.
 */
function StaffLines({
  payment,
  today,
}: {
  payment: PaymentEntry;
  today: string;
}) {
  const who = [
    payment.receiptNumber && `Receipt ${payment.receiptNumber}`,
    payment.recordedBy && `by ${payment.recordedBy}`,
    payment.replacesPaymentId && "correction",
    payment.note,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <span
        className={`block font-medium tabular-nums ${payment.void ? "text-muted line-through" : ""}`}
      >
        {formatPaise(payment.amountPaise)} · {methodLabels[payment.method]}
      </span>
      <span className="block text-sm text-muted">
        Paid {formatShortDate(payment.paidOn, today)}
        {payment.covers && <> · {shortCoverText(payment.covers, today)}</>}
      </span>
      {who && <span className="block text-sm text-muted">{who}</span>}
      {payment.skips && !payment.void && (
        <span className="block text-sm">
          Skipped {skipText(payment.skips)}, so{" "}
          {payment.skips.months === 1 ? "it isn't" : "they aren't"} owed
        </span>
      )}
      {payment.void && (
        <span className="block text-sm">
          <strong>Voided</strong> {formatDateTime(payment.void.voidedAt)}:{" "}
          {payment.void.reason}
        </span>
      )}
    </>
  );
}

/** "for 2 Jul", "for 2 Jul – 2 Sep": the months a payment paid for. */
function shortCoverText(
  covers: NonNullable<PaymentEntry["covers"]>,
  today: string,
): string {
  return covers.from === covers.to
    ? `for ${formatShortDate(covers.from, today)}`
    : `for ${formatShortDate(covers.from, today)} – ${formatShortDate(covers.to, today)}`;
}

/** Correct or void one payment: one form at a time. */
function OwnerCorrections({
  payment,
  today,
}: {
  payment: PaymentEntry;
  today: string;
}) {
  return (
    <Tabs
      label="Fix this payment"
      tabs={[
        {
          id: "correct",
          label: "Correct",
          content: (
            <ActionForm
              action={correctPayment}
              submitLabel="Save correction"
              className="max-w-lg space-y-4"
            >
              <p className="text-sm text-muted">
                Voids this entry and records the right one in its place.
              </p>
              <input type="hidden" name="paymentId" value={payment.id} />
              <PaymentFields
                today={today}
                defaults={{
                  amount: paiseToInput(payment.amountPaise),
                  method: payment.method,
                  paidOn: payment.paidOn,
                  receiptNumber: payment.receiptNumber,
                  note: payment.note,
                }}
              />
              <ReasonField />
            </ActionForm>
          ),
        },
        {
          id: "void",
          label: "Void",
          content: (
            <ActionForm
              action={voidPayment}
              submitLabel="Void payment"
              variant="outline-dark"
              className="max-w-lg space-y-4"
            >
              <p className="text-sm text-muted">
                For an entry that should never have been made. It stays in the
                history, crossed out.
              </p>
              <input type="hidden" name="paymentId" value={payment.id} />
              <ReasonField />
            </ActionForm>
          ),
        },
      ]}
    />
  );
}

function ReasonField() {
  return (
    <Field label="Reason" hint="Kept in the audit log">
      <input
        name="reason"
        required
        minLength={3}
        maxLength={500}
        className={inputClass}
      />
    </Field>
  );
}
