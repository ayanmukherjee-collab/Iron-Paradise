// Files the phone builds itself and saves, with no server in between.
import { checkInUrl } from "@/attendance/code";
import { printedQrPdf } from "@/attendance/qr-pdf";
import { gym } from "@/content/landing";
import { formatDate, todayAtGym } from "@/lib/dates";
import { env } from "./env";

export interface FileToSave {
  body: BlobPart;
  name: string;
  type: string;
}

/**
 * Hands the bytes to the browser as a download. Call it straight from a tap
 * when the file can be built without waiting, so the browser treats the
 * download as the user's own.
 */
export function saveFile({ body, name, type }: FileToSave) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `iron-paradise-${name}`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The printed check-in sheet for `code`, as an A4 PDF. */
export function printedQrFile(code: string): FileToSave {
  const pdf = printedQrPdf({
    url: checkInUrl(code, env.siteUrl),
    gymName: gym.name,
    madeOn: formatDate(todayAtGym()),
  });
  return {
    body: new Uint8Array(pdf),
    name: "check-in-qr.pdf",
    type: "application/pdf",
  };
}
