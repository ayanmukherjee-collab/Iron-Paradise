import { encode } from "uqr";
import { describe, expect, it } from "vitest";
import { printedQrPdf } from "@/attendance/qr-pdf";

const sheet = {
  url: "https://example.test/app/check-in?code=abc123",
  gymName: "Iron Paradise",
  madeOn: "16 Nov 2026",
};

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe("printed QR PDF", () => {
  it("is a one-page PDF with the sheet's text", () => {
    const pdf = text(printedQrPdf(sheet));
    expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(pdf).toContain("/Count 1");
    expect(pdf).toContain("(IRON PARADISE)");
    expect(pdf).toContain("(Check in here)");
    expect(pdf).toContain("Sheet made 16 Nov 2026");
  });

  it("points every cross-reference entry at its object", () => {
    const pdf = text(printedQrPdf(sheet));
    const xrefAt = Number(/startxref\n(\d+)/.exec(pdf)![1]);
    expect(pdf.slice(xrefAt, xrefAt + 4)).toBe("xref");

    const entries = [...pdf.slice(xrefAt).matchAll(/^(\d{10}) 00000 n $/gm)];
    expect(entries).toHaveLength(7);
    entries.forEach(([, offset], index) => {
      expect(pdf.slice(Number(offset)).startsWith(`${index + 1} 0 obj`)).toBe(
        true,
      );
    });
  });

  it("gives the content stream its true length", () => {
    const pdf = text(printedQrPdf(sheet));
    const match = /<< \/Length (\d+) >>\nstream\n/.exec(pdf)!;
    const start = match.index + match[0].length;
    expect(pdf.slice(start + Number(match[1])).startsWith("endstream")).toBe(
      true,
    );
  });

  it("draws the same QR as every earlier sheet for the code", () => {
    // Sheets are already up at the desk: the pattern must stay the one
    // uqr makes with error correction M and a 4-module quiet zone.
    const { data, size } = encode(sheet.url, { ecc: "M", border: 4 });
    const pdf = text(printedQrPdf(sheet));
    // Only the QR's dark runs are drawn with `re`.
    const runs = [
      ...pdf.matchAll(/^([\d.]+) ([\d.]+) ([\d.]+) ([\d.]+) re$/gm),
    ].map((match) => match.slice(1).map(Number));
    const cell = runs[0][3];
    // The finder squares make the first dark row and column the ones just
    // inside the quiet zone.
    const quiet = 4;
    const left = Math.min(...runs.map(([x]) => x));
    const top = Math.max(...runs.map(([, y, , h]) => y + h));
    const drawn = Array.from({ length: size }, () =>
      Array<boolean>(size).fill(false),
    );
    for (const [x, y, width] of runs) {
      const row = quiet + Math.round((top - y) / cell) - 1;
      const first = quiet + Math.round((x - left) / cell);
      for (let column = 0; column < Math.round(width / cell); column++) {
        drawn[row][first + column] = true;
      }
    }
    expect(drawn).toEqual(data);
  });

  it("sets the letter spacing on every line", () => {
    const pdf = text(printedQrPdf(sheet));
    const lines = pdf.match(/BT .*? ET/g) ?? [];
    expect(lines.length).toBeGreaterThan(5);
    for (const line of lines) expect(line).toMatch(/ Tc /);
  });

  it("draws the QR and escapes text that would break the file", () => {
    const pdf = text(printedQrPdf({ ...sheet, gymName: "Gym (North) \\ ₹" }));
    expect(pdf).toContain("(GYM \\(NORTH\\) \\\\ )");
    // Dark modules are drawn as filled rectangles.
    expect((pdf.match(/ re\n/g) ?? []).length).toBeGreaterThan(50);
  });
});
