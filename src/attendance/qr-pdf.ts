// The printed check-in QR as a one-page A4 PDF, ready to stick at the desk.
// Written by hand rather than with a PDF library to keep the phone's
// download small: the QR, the logo and the frame are drawn as vector shapes
// (sharp at any print size) and the text uses Helvetica, which every PDF
// reader has built in, so no font is embedded. Text must stay plain ASCII
// for that reason.
//
// The QR is encoded exactly as before (error correction M, 4-module quiet
// zone), so a fresh sheet carries the same pattern as one already printed
// for the same code. Only the layout around it may change.
import { encode } from "uqr";
import {
  logoBowl,
  logoDot,
  logoHeight,
  logoStem,
  logoWidth,
} from "@/components/brand/logo-shape";

const pageWidth = 595.28; // A4 in points
const pageHeight = 841.89;
const centre = pageWidth / 2;

// Advance widths (per 1000 units) for ASCII 32-126, from the standard AFM
// metrics. Only used to centre lines, so small rounding doesn't matter.
const regularWidths = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584,
  584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278,
  278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222,
  500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500,
  500, 334, 260, 334, 584,
];
const boldWidths = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584,
  584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611,
  833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333,
  278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278,
  556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556,
  500, 389, 280, 389, 584,
];

type Font = "regular" | "bold";

interface TextStyle {
  font: Font;
  size: number;
  /** 0 is black, 1 is white. */
  gray?: number;
  /** Extra space after each letter, in points. */
  tracking?: number;
}

/** Keeps only printable ASCII, so the built-in fonts can draw every character. */
function ascii(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, "");
}

function textWidth(text: string, { font, size, tracking = 0 }: TextStyle) {
  const widths = font === "bold" ? boldWidths : regularWidths;
  let units = 0;
  for (const char of text) {
    units += widths[char.charCodeAt(0) - 32] ?? 556;
  }
  // Tracking follows every letter; the last one's isn't seen.
  return (units / 1000) * size + tracking * Math.max(text.length - 1, 0);
}

function pdfString(text: string): string {
  return `(${ascii(text).replace(/[\\()]/g, (char) => `\\${char}`)})`;
}

const n = (value: number) => Number(value.toFixed(2)).toString();

/** One line of text centred on `x`, its baseline at `y`. */
function textAt(text: string, style: TextStyle, x: number, y: number) {
  const clean = ascii(text);
  const left = x - textWidth(clean, style) / 2;
  const name = style.font === "bold" ? "/F2" : "/F1";
  // Tc outlives ET, so every line sets its own, 0 included.
  const tracking = n(style.tracking ?? 0);
  return `${n(style.gray ?? 0)} g BT ${name} ${style.size} Tf ${tracking} Tc ${n(left)} ${n(y)} Td ${pdfString(clean)} Tj ET\n`;
}

// Kappa: how far a cubic Bezier's handles reach to draw a quarter circle.
const k = 0.5523;

function circle(cx: number, cy: number, r: number): string {
  const h = r * k;
  return (
    `${n(cx + r)} ${n(cy)} m ` +
    `${n(cx + r)} ${n(cy + h)} ${n(cx + h)} ${n(cy + r)} ${n(cx)} ${n(cy + r)} c ` +
    `${n(cx - h)} ${n(cy + r)} ${n(cx - r)} ${n(cy + h)} ${n(cx - r)} ${n(cy)} c ` +
    `${n(cx - r)} ${n(cy - h)} ${n(cx - h)} ${n(cy - r)} ${n(cx)} ${n(cy - r)} c ` +
    `${n(cx + h)} ${n(cy - r)} ${n(cx + r)} ${n(cy - h)} ${n(cx + r)} ${n(cy)} c h\n`
  );
}

/**
 * A rectangle from its bottom-left corner, with rounded corners. `top` and
 * `bottom` set the radius of each pair, so a tab can be square on one side.
 */
function roundedRect(
  x: number,
  y: number,
  width: number,
  height: number,
  { top, bottom }: { top: number; bottom: number },
): string {
  const right = x + width;
  const upper = y + height;
  return (
    `${n(x + bottom)} ${n(y)} m ${n(right - bottom)} ${n(y)} l ` +
    `${n(right - bottom + bottom * k)} ${n(y)} ${n(right)} ${n(y + bottom - bottom * k)} ${n(right)} ${n(y + bottom)} c ` +
    `${n(right)} ${n(upper - top)} l ` +
    `${n(right)} ${n(upper - top + top * k)} ${n(right - top + top * k)} ${n(upper)} ${n(right - top)} ${n(upper)} c ` +
    `${n(x + top)} ${n(upper)} l ` +
    `${n(x + top - top * k)} ${n(upper)} ${n(x)} ${n(upper - top + top * k)} ${n(x)} ${n(upper - top)} c ` +
    `${n(x)} ${n(y + bottom)} l ` +
    `${n(x)} ${n(y + bottom - bottom * k)} ${n(x + bottom - bottom * k)} ${n(y)} ${n(x + bottom)} ${n(y)} c h\n`
  );
}

/**
 * An SVG path (the commands the logo uses: M, L, H, V, C, S, Z, either case)
 * as PDF path operators, each point passed through `place`.
 */
function svgPath(
  d: string,
  place: (x: number, y: number) => [number, number],
): string {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  let index = 0;
  let command = "";
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  // The second handle of the last curve, mirrored by S.
  let handle: [number, number] | null = null;
  let out = "";
  const next = () => Number(tokens[index++]);
  const point = (px: number, py: number) => {
    const [a, b] = place(px, py);
    return `${n(a)} ${n(b)}`;
  };

  while (index < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[index])) command = tokens[index++];
    const relative = command === command.toLowerCase();
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    switch (command.toLowerCase()) {
      case "m": {
        x = ox + next();
        y = oy + next();
        [startX, startY] = [x, y];
        out += `${point(x, y)} m\n`;
        // Further pairs after a move are lines.
        command = relative ? "l" : "L";
        handle = null;
        break;
      }
      case "l": {
        x = ox + next();
        y = oy + next();
        out += `${point(x, y)} l\n`;
        handle = null;
        break;
      }
      case "h": {
        x = ox + next();
        out += `${point(x, y)} l\n`;
        handle = null;
        break;
      }
      case "v": {
        y = oy + next();
        out += `${point(x, y)} l\n`;
        handle = null;
        break;
      }
      case "c":
      case "s": {
        let x1: number;
        let y1: number;
        if (command.toLowerCase() === "c") {
          x1 = ox + next();
          y1 = oy + next();
        } else {
          [x1, y1] = handle ? [2 * x - handle[0], 2 * y - handle[1]] : [x, y];
        }
        const x2 = ox + next();
        const y2 = oy + next();
        x = ox + next();
        y = oy + next();
        out += `${point(x1, y1)} ${point(x2, y2)} ${point(x, y)} c\n`;
        handle = [x2, y2];
        break;
      }
      case "z": {
        out += "h\n";
        [x, y] = [startX, startY];
        handle = null;
        break;
      }
      default:
        throw new Error(`Unsupported path command ${command}`);
    }
  }
  return out;
}

/** The logo, `height` tall, its top centre at (x, top). */
function logo(x: number, top: number, height: number): string {
  const scale = height / logoHeight;
  const left = x - (logoWidth * scale) / 2;
  const place = (px: number, py: number): [number, number] => [
    left + px * scale,
    top - py * scale,
  ];
  const [stemX, stemTop] = place(logoStem.x, logoStem.y);
  const stemWidth = logoStem.width * scale;
  const stemHeight = logoStem.height * scale;
  const radius = logoStem.radius * scale;
  const [dotX, dotY] = place(logoDot.cx, logoDot.cy);
  return (
    roundedRect(stemX, stemTop - stemHeight, stemWidth, stemHeight, {
      top: radius,
      bottom: radius,
    }) +
    circle(dotX, dotY, logoDot.r * scale) +
    svgPath(logoBowl, place) +
    "f\n"
  );
}

/**
 * Halftone dots fanning out from a page corner, shrinking with distance, in
 * the comic style of the gym's art. `toward` points into the page.
 */
function halftone(
  [cornerX, cornerY]: [number, number],
  [towardX, towardY]: [number, number],
  reach: number,
): string {
  const spacing = 12;
  const largest = 5;
  let out = "";
  for (let row = 0; row * spacing <= reach; row += 1) {
    for (let column = 0; column * spacing <= reach; column += 1) {
      // Every other row shifts half a step, like a print screen.
      const dx = column * spacing + (row % 2 ? spacing / 2 : 0);
      const dy = row * spacing;
      const r = largest * (1 - Math.hypot(dx, dy) / reach);
      if (r < 0.7) continue;
      out += circle(cornerX + towardX * dx, cornerY + towardY * dy, r);
    }
  }
  return out;
}

export interface PrintedQrSheet {
  /** What the QR opens: the check-in link with the printed code. */
  url: string;
  gymName: string;
  /** "16 Nov 2026", printed small so an old sheet is easy to spot. */
  madeOn: string;
}

/** The PDF file's bytes. */
export function printedQrPdf(sheet: PrintedQrSheet): Uint8Array {
  // Distances from the top of the page, turned into PDF's bottom-up y.
  const fromTop = (distance: number) => pageHeight - distance;
  let content = "";

  // Halftone in the top corners, either side of the logo and clear of the
  // text and the QR.
  content += `0 g\n`;
  content += halftone([0, pageHeight], [1, -1], 150);
  content += halftone([pageWidth, pageHeight], [-1, -1], 150);
  content += `f\n`;

  // The gym's mark and name.
  content += `0 g\n${logo(centre, fromTop(52), 46)}`;
  content += textAt(
    sheet.gymName.toUpperCase(),
    { font: "bold", size: 14, tracking: 4 },
    centre,
    fromTop(124),
  );

  content += textAt(
    "Check in here",
    { font: "bold", size: 50 },
    centre,
    fromTop(190),
  );
  content += textAt(
    "Scan this code with the app every time you train.",
    { font: "regular", size: 14, gray: 0.35 },
    centre,
    fromTop(218),
  );

  // The QR in a thick rounded frame, its quiet zone inside the white.
  const { data, size } = encode(sheet.url, { ecc: "M", border: 4 });
  const qrSide = 320;
  const frame = 12;
  const outer = qrSide + frame * 2;
  const frameLeft = centre - outer / 2;
  const frameBottom = fromTop(250) - outer;
  content += `0 g\n`;
  content += roundedRect(frameLeft, frameBottom, outer, outer, {
    top: 26,
    bottom: 26,
  });
  content += roundedRect(
    frameLeft + frame,
    frameBottom + frame,
    qrSide,
    qrSide,
    { top: 14, bottom: 14 },
  );
  content += `f*\n`;

  // A tab under the frame, joined to it, naming what to scan with.
  const tabWidth = 236;
  const tabHeight = 40;
  content += roundedRect(
    centre - tabWidth / 2,
    frameBottom - tabHeight,
    tabWidth,
    tabHeight + frame,
    { top: 0, bottom: 14 },
  );
  content += `f\n`;
  content += textAt(
    "SCAN WITH THE APP",
    { font: "bold", size: 13, gray: 1, tracking: 2 },
    centre,
    frameBottom - tabHeight + 15,
  );

  const cell = qrSide / size;
  const qrLeft = frameLeft + frame;
  const qrTop = frameBottom + frame + qrSide;
  content += `0 g\n`;
  data.forEach((row, y) => {
    // Runs of dark modules become one rectangle each, keeping the file small.
    let x = 0;
    while (x < size) {
      if (!row[x]) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < size && row[x]) x += 1;
      content += `${n(qrLeft + start * cell)} ${n(qrTop - (y + 1) * cell)} ${n((x - start) * cell)} ${n(cell)} re\n`;
    }
  });
  content += `f\n`;

  // Three steps, numbered in circles joined by a hairline.
  const stepsY = frameBottom - tabHeight - 52;
  const gap = 168;
  const steps = ["Open the app", "Tap Check in", "Scan this code"];
  const radius = 15;
  content += `0.8 G 1 w ${n(centre - gap + radius + 8)} ${n(stepsY)} m ${n(centre - radius - 8)} ${n(stepsY)} l S\n`;
  content += `${n(centre + radius + 8)} ${n(stepsY)} m ${n(centre + gap - radius - 8)} ${n(stepsY)} l S\n`;
  steps.forEach((label, index) => {
    const x = centre + (index - 1) * gap;
    content += `0 g\n${circle(x, stepsY, radius)}f\n`;
    content += textAt(
      String(index + 1),
      { font: "bold", size: 15, gray: 1 },
      x,
      stepsY - 5.3,
    );
    content += textAt(label, { font: "bold", size: 14 }, x, stepsY - 38);
  });

  content += textAt(
    "No app yet? Ask at the front desk and we will mark you in.",
    { font: "regular", size: 12, gray: 0.35 },
    centre,
    stepsY - 70,
  );

  // A hairline and the small print, so an old sheet is easy to spot.
  content += `0.85 G 0.75 w 56 52 m ${n(pageWidth - 56)} 52 l S\n`;
  content += textAt(
    `Sheet made ${sheet.madeOn}. If check-in says the code is wrong, ask for a new sheet.`,
    { font: "regular", size: 9, gray: 0.5 },
    centre,
    34,
  );

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(pageWidth)} ${n(pageHeight)}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    `<< /Title ${pdfString(`${sheet.gymName} check-in QR`)} /Producer (Iron Paradise) >>`,
  ];

  // Everything above is ASCII, so string length equals byte length and the
  // cross-reference offsets can be counted in characters.
  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(file.length);
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    file += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

  return new TextEncoder().encode(file);
}
