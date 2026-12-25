import path from "node:path";
import {
  ageOn,
  formatDate,
  genderLabels,
  PRESCRIPTION_HEADINGS,
  prescriptionCells,
  type PrescriptionDetails,
} from "@ayurcare/shared";
// Embedded fonts, because the standard PDF fonts can't show letters such as "ā" in medicine names.
import boldFont from "dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf" with { type: "file" };
import regularFont from "dejavu-fonts-ttf/ttf/DejaVuSans.ttf" with { type: "file" };
import PDFDocument from "pdfkit";
// The web app's ayurcare-logo.svg as a picture, because PDFKit can't draw SVG files.
import logo from "../assets/logo.png" with { type: "file" };

// An import is an absolute path in development, and relative to the bundle in production.
const filePath = (file: string) => path.resolve(import.meta.dir, file);

const MARGIN = 50;
const LOGO_WIDTH = 150;
const LOGO_HEIGHT = LOGO_WIDTH * (248 / 1144);
const GREY = "#a8a29e";
/** Together as wide as the text area of an A4 page. */
const COLUMN_WIDTHS = [115, 75, 85, 75, 40, 105];
const CELL_GAP = 6;
const CELL_PADDING = 5;
const SIGNATURE_WIDTH = 170;
const SIGNATURE_HEIGHT = 90;

/** The same content as the printed page in the web app (PrescriptionSheet). */
export function prescriptionPdf(prescription: PrescriptionDetails): Promise<Buffer> {
  const { patient, doctor, visit, items, notes } = prescription;
  const doc = new PDFDocument({
    size: "A4",
    margin: MARGIN,
    font: filePath(regularFont),
    lang: "en-IN",
    info: { Title: `Prescription ${visit.visitCode}`, Author: "AyurCare" },
  });
  const result = new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  doc.registerFont("regular", filePath(regularFont));
  doc.registerFont("bold", filePath(boldFont));

  const width = doc.page.width - 2 * MARGIN;
  const half = width / 2 - 10;

  /** Two columns of lines, the first line of each in bold. Continues below the longer one. */
  function columns(left: string[], right: string[]) {
    const top = doc.y;
    const draw = (lines: string[], x: number, align: "left" | "right") => {
      doc.y = top;
      lines.forEach((line, index) => {
        doc.font(index === 0 ? "bold" : "regular").text(line, x, doc.y, { width: half, align });
      });
      return doc.y;
    };
    doc.y = Math.max(
      draw(left, MARGIN, "left"),
      draw(right, doc.page.width - MARGIN - half, "right"),
    );
  }

  doc.image(filePath(logo), MARGIN, MARGIN, { width: LOGO_WIDTH });
  doc.y = MARGIN + LOGO_HEIGHT + 10;
  doc.fontSize(10);
  columns(
    ["Prescription"],
    [
      doctor.name,
      ...(doctor.qualification ? [doctor.qualification] : []),
      ...(doctor.registrationNo ? [`Reg. no. ${doctor.registrationNo}`] : []),
    ],
  );
  doc.y += 10;
  doc
    .moveTo(MARGIN, doc.y)
    .lineTo(MARGIN + width, doc.y)
    .strokeColor(GREY)
    .stroke();
  doc.y += 12;

  const age = patient.dateOfBirth && `${ageOn(patient.dateOfBirth, visit.visitDate)} years`;
  columns(
    [
      patient.name,
      [genderLabels[patient.gender], age].filter(Boolean).join(", "),
      `Patient ID ${patient.patientCode}`,
    ],
    [formatDate(visit.visitDate), `Visit ${visit.visitCode}`],
  );
  doc.y += 18;

  /** Not doc.table(): it can replace text with "…", which must never happen to a dosage. */
  function row(cells: readonly string[], font: "regular" | "bold") {
    doc.font(font).fontSize(9);
    const widths = COLUMN_WIDTHS.map((column) => column - CELL_GAP);
    const heights = cells.map((cell, index) => doc.heightOfString(cell, { width: widths[index] }));
    const height = Math.max(...heights) + 2 * CELL_PADDING;
    if (doc.y + height > doc.page.height - MARGIN) {
      doc.addPage();
      row(PRESCRIPTION_HEADINGS, "bold");
      doc.font(font);
    }
    const top = doc.y;
    let x = MARGIN;
    cells.forEach((cell, index) => {
      doc.text(cell, x, top + CELL_PADDING, { width: widths[index] });
      x += COLUMN_WIDTHS[index] ?? 0;
    });
    doc.y = top + height;
    doc
      .moveTo(MARGIN, doc.y)
      .lineTo(MARGIN + width, doc.y)
      .lineWidth(0.5)
      .strokeColor(GREY)
      .stroke();
  }
  row(PRESCRIPTION_HEADINGS, "bold");
  for (const item of items) row(prescriptionCells(item), "regular");

  doc.font("regular").fontSize(10);
  if (notes) {
    doc.y += 16;
    doc.text(notes, MARGIN, doc.y, { width });
  }

  if (doc.y + SIGNATURE_HEIGHT > doc.page.height - MARGIN) doc.addPage();
  else doc.y += 60;
  const signatureX = doc.page.width - MARGIN - SIGNATURE_WIDTH;
  doc
    .moveTo(signatureX, doc.y)
    .lineTo(signatureX + SIGNATURE_WIDTH, doc.y)
    .strokeColor(GREY)
    .stroke();
  doc.text(doctor.name, signatureX, doc.y + 6, { width: SIGNATURE_WIDTH, align: "center" });

  doc.end();
  return result;
}
