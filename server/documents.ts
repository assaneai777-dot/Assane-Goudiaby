import mammoth from "mammoth";
import { extractText } from "unpdf";
import { jsPDF } from "jspdf";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import ExcelJS from "exceljs";
import PptxGenJS from "pptxgenjs";
import JSZip from "jszip";

export interface ParsedUploadResult {
  extractedText: string;
  pageCount: number;
  pages: string[];
  previewDataUrl?: string;
}

export async function parseUploadedDocument(
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<ParsedUploadResult> {
  const lowerName = filename.toLowerCase();

  if (mimeType.startsWith("image/")) {
    const base64 = buffer.toString("base64");
    return {
      extractedText: "",
      pageCount: 1,
      pages: [],
      previewDataUrl: `data:${mimeType};base64,${base64}`,
    };
  }

  if (mimeType === "application/pdf" || lowerName.endsWith(".pdf")) {
    try {
      const uint8 = new Uint8Array(buffer);
      const { text, totalPages } = await extractText(uint8, { mergePages: false });
      const pages = Array.isArray(text)
        ? text.map((p) => String(p).trim())
        : [String(text ?? "").trim()];
      const merged = pages
        .map((p, idx) => `--- Page ${idx + 1} ---\n${p}`)
        .join("\n\n");
      return {
        extractedText: merged.trim(),
        pageCount: totalPages || pages.length || 1,
        pages,
      };
    } catch {
      return {
        extractedText: "",
        pageCount: 1,
        pages: [],
      };
    }
  }

  if (
    mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    lowerName.endsWith(".docx")
  ) {
    try {
      const res = await mammoth.extractRawText({ buffer });
      const clean = (res.value || "").trim();
      return {
        extractedText: clean,
        pageCount: 1,
        pages: clean ? [clean] : [],
      };
    } catch {
      return {
        extractedText: "",
        pageCount: 1,
        pages: [],
      };
    }
  }

  if (mimeType.startsWith("text/") || lowerName.endsWith(".txt")) {
    const clean = buffer.toString("utf-8").trim();
    return {
      extractedText: clean,
      pageCount: 1,
      pages: clean ? [clean] : [],
    };
  }

  throw new Error("Format de fichier non pris en charge.");
}

export interface DocumentPayload {
  title: string;
  subtitle?: string;
  classe?: string;
  matiere?: string;
  sections: Array<{
    heading: string;
    body: string;
    bullets?: string[];
  }>;
  tableRows?: Array<string[]>;
}

export async function generateBinaryDocument(
  format: "pdf" | "docx" | "xlsx" | "pptx" | "zip",
  payload: DocumentPayload
): Promise<{ buffer: Buffer; mimeType: string; extension: string }> {
  if (format === "pdf") {
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    let y = 20;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(15, 23, 42);
    doc.text(payload.title.slice(0, 80), 15, y);
    y += 8;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    const metaLine = [payload.classe, payload.matiere, payload.subtitle]
      .filter(Boolean)
      .join(" · ");
    if (metaLine) {
      doc.text(metaLine, 15, y);
      y += 8;
    }
    doc.setDrawColor(203, 213, 225);
    doc.line(15, y, 195, y);
    y += 8;

    for (const sec of payload.sections) {
      if (y > 270) {
        doc.addPage();
        y = 20;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.setTextColor(2, 132, 199);
      doc.text(sec.heading, 15, y);
      y += 6;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(sec.body || "", 180) as string[];
      for (const line of lines) {
        if (y > 278) {
          doc.addPage();
          y = 20;
        }
        doc.text(line, 15, y);
        y += 5.5;
      }

      if (sec.bullets && sec.bullets.length > 0) {
        for (const b of sec.bullets) {
          const bLines = doc.splitTextToSize(`• ${b}`, 175) as string[];
          for (const bl of bLines) {
            if (y > 278) {
              doc.addPage();
              y = 20;
            }
            doc.text(bl, 19, y);
            y += 5.5;
          }
        }
      }
      y += 4;
    }

    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("Jäng AI — Apprendre, comprendre et réussir (Sénégal)", 15, 288);

    const arrBuf = doc.output("arraybuffer");
    return {
      buffer: Buffer.from(arrBuf),
      mimeType: "application/pdf",
      extension: "pdf",
    };
  }

  if (format === "docx") {
    const children: Paragraph[] = [
      new Paragraph({
        text: payload.title,
        heading: HeadingLevel.TITLE,
      }),
    ];
    const meta = [payload.classe, payload.matiere, payload.subtitle]
      .filter(Boolean)
      .join(" · ");
    if (meta) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: meta, italics: true, color: "475569" })],
        })
      );
    }

    for (const sec of payload.sections) {
      children.push(
        new Paragraph({
          text: sec.heading,
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 240, after: 120 },
        })
      );
      if (sec.body) {
        children.push(
          new Paragraph({
            text: sec.body,
            spacing: { after: 120 },
          })
        );
      }
      if (sec.bullets) {
        for (const b of sec.bullets) {
          children.push(
            new Paragraph({
              text: b,
              bullet: { level: 0 },
            })
          );
        }
      }
    }

    const doc = new Document({
      sections: [{ children }],
    });
    const buffer = await Packer.toBuffer(doc);
    return {
      buffer,
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      extension: "docx",
    };
  }

  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Jäng AI";
    const sheet = workbook.addWorksheet("Fiche Jäng AI");

    sheet.addRow([payload.title]);
    sheet.addRow([
      [payload.classe, payload.matiere, payload.subtitle].filter(Boolean).join(" · "),
    ]);
    sheet.addRow([]);

    if (payload.tableRows && payload.tableRows.length > 0) {
      for (const row of payload.tableRows) {
        sheet.addRow(row);
      }
    } else {
      sheet.addRow(["Rubrique", "Contenu", "Points clés"]);
      for (const sec of payload.sections) {
        sheet.addRow([
          sec.heading,
          sec.body,
          (sec.bullets || []).join(" ; "),
        ]);
      }
    }

    sheet.columns.forEach((col) => {
      col.width = 36;
    });

    const raw = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(raw),
      mimeType:
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      extension: "xlsx",
    };
  }

  if (format === "pptx") {
    const pptx = new PptxGenJS();
    pptx.author = "Jäng AI";
    pptx.title = payload.title;

    const titleSlide = pptx.addSlide();
    titleSlide.background = { color: "0F172A" };
    titleSlide.addText(payload.title, {
      x: 0.8,
      y: 1.8,
      w: 8.4,
      h: 1.4,
      fontSize: 28,
      bold: true,
      color: "FFFFFF",
    });
    const sub = [payload.classe, payload.matiere, payload.subtitle]
      .filter(Boolean)
      .join(" · ");
    titleSlide.addText(sub || "Jäng AI — Apprendre, comprendre et réussir", {
      x: 0.8,
      y: 3.4,
      w: 8.4,
      h: 0.8,
      fontSize: 15,
      color: "38BDF8",
    });

    for (const sec of payload.sections) {
      const slide = pptx.addSlide();
      slide.background = { color: "F8FAFC" };
      slide.addText(sec.heading, {
        x: 0.6,
        y: 0.5,
        w: 8.8,
        h: 0.7,
        fontSize: 20,
        bold: true,
        color: "0284C7",
      });
      const textItems: string[] = [];
      if (sec.body) textItems.push(sec.body);
      if (sec.bullets) {
        for (const b of sec.bullets) textItems.push(`• ${b}`);
      }
      slide.addText(textItems.join("\n\n"), {
        x: 0.6,
        y: 1.4,
        w: 8.8,
        h: 3.8,
        fontSize: 14,
        color: "1E293B",
        valign: "top",
      });
    }

    const out = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
    return {
      buffer: Buffer.from(out),
      mimeType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      extension: "pptx",
    };
  }

  // ZIP pack containing PDF + DOCX + TXT summary
  const zip = new JSZip();
  const pdfRes = await generateBinaryDocument("pdf", payload);
  const docxRes = await generateBinaryDocument("docx", payload);

  const safeSlug =
    payload.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 40) || "document_jang_ai";

  zip.file(`${safeSlug}.pdf`, pdfRes.buffer);
  zip.file(`${safeSlug}.docx`, docxRes.buffer);
  const readmeText = [
    payload.title,
    [payload.classe, payload.matiere].filter(Boolean).join(" · "),
    "",
    ...payload.sections.map(
      (s) => `## ${s.heading}\n${s.body}\n${(s.bullets || []).map((b) => `- ${b}`).join("\n")}`
    ),
  ].join("\n\n");
  zip.file("resume.txt", readmeText);

  const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
  return {
    buffer: zipBuffer,
    mimeType: "application/zip",
    extension: "zip",
  };
}
