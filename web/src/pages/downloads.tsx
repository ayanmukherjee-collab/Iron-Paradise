// The old app served these files from Route Handlers on the Worker
// (src/app/app/payments/export, src/app/app/attendance/setup/printed-qr).
// Here the phone builds them from the same data with the same code and
// saves them, then goes back to the page the link was on.
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { todayAtGym } from "@/lib/dates";
import { ledgerTable, sheetTable, toCsv, toXlsx } from "@/payments/export";
import { sheetMonths } from "@/payments/sheet";
import { getCheckInSetup } from "../data/attendance";
import { getPaymentSheet, listLedgerForExport } from "../data/payments";
import { useTitle } from "../data/use-load";
import { printedQrFile, saveFile, type FileToSave } from "../lib/save-file";

/** Builds a file once, saves it, then returns to `back`. */
function Download({
  build,
  back,
}: {
  build: () => Promise<FileToSave>;
  back: string;
}) {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    build().then(
      (file) => {
        saveFile(file);
        navigate(back, { replace: true });
      },
      (failure: unknown) =>
        setError(
          failure instanceof Error && failure.message
            ? failure.message
            : "Couldn't make the file. Check your connection and try again.",
        ),
    );
  }, [build, back, navigate]);

  return error ? (
    <p role="alert" className="callout">
      {error}
    </p>
  ) : (
    <p role="status" className="page-title">
      Preparing your file…
    </p>
  );
}

const formats = new Set(["csv", "xlsx", "ledger"]);

export function PaymentsExportPage() {
  useTitle("Export");
  const [params] = useSearchParams();
  const format = params.get("format") ?? "csv";
  const to = params.get("to");

  async function build(): Promise<FileToSave> {
    if (!formats.has(format)) throw new Error("Unknown export format");
    const today = todayAtGym();
    if (format === "ledger") {
      const table = ledgerTable(await listLedgerForExport());
      return {
        body: toCsv(table),
        name: `payments-ledger-${today}.csv`,
        type: "text/csv;charset=utf-8",
      };
    }
    const months = sheetMonths(to, today);
    const sheet = sheetTable(await getPaymentSheet(months), months);
    const name = `payment-sheet-${months[0]}-to-${months.at(-1)}`;
    if (format === "csv") {
      return {
        body: toCsv(sheet),
        name: `${name}.csv`,
        type: "text/csv;charset=utf-8",
      };
    }
    const ledger = ledgerTable(await listLedgerForExport());
    const workbook = toXlsx([
      { name: "Sheet", table: sheet },
      { name: "Payments", table: ledger },
    ]);
    return {
      body: new Uint8Array(workbook),
      name: `${name}.xlsx`,
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    };
  }

  return <Download build={build} back="/app/payments" />;
}

export function PrintedQrPage() {
  useTitle("Printed QR");

  async function build(): Promise<FileToSave> {
    const setup = await getCheckInSetup();
    if (!setup.printedQrEnabled) {
      throw new Error(
        "The printed QR is switched off. Switch it on to download it.",
      );
    }
    return printedQrFile(setup.printedCode);
  }

  return <Download build={build} back="/app/attendance/setup" />;
}
