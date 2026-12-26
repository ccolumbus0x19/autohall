import ExcelJS from "exceljs";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatDateFR, formatMAD } from "@/lib/domain/formatters";

export interface ReportExportPayload {
  dealershipName: string;
  generatedAt: string;
  kpis: { label: string; value: string }[];
  salesByMonth: { month: string; units: number; revenue: number }[];
  salesByVehicle: { vehicle: string; units: number; revenue: number }[];
  salesBySalesperson: { name: string; units: number; revenue: number; conversion: number }[];
}

function safe(v: string | number): string {
  return String(v ?? "")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[—–]/g, "-")
    .replace(/[^\x20-\xFF]/g, "");
}

export async function generateReportsExcel(payload: ReportExportPayload): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Auto Hall CRM";
  workbook.created = new Date();

  const summary = workbook.addWorksheet("Synthèse");
  summary.columns = [
    { header: "Indicateur", key: "label", width: 38 },
    { header: "Valeur", key: "value", width: 26 },
  ];
  summary.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  summary.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0B192C" },
  };
  summary.addRow({ label: "Concession", value: payload.dealershipName });
  summary.addRow({ label: "Date du rapport", value: formatDateFR(payload.generatedAt) });
  summary.addRow({ label: "", value: "" });
  payload.kpis.forEach((k) => summary.addRow(k));

  const monthly = workbook.addWorksheet("Ventes mensuelles");
  monthly.columns = [
    { header: "Mois", key: "month", width: 22 },
    { header: "Véhicules livrés", key: "units", width: 20 },
    { header: "Chiffre d'affaires (MAD)", key: "revenue", width: 28 },
  ];
  monthly.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  monthly.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4ED8" },
  };
  payload.salesByMonth.forEach((row) => monthly.addRow(row));

  const byVehicle = workbook.addWorksheet("Par véhicule");
  byVehicle.columns = [
    { header: "Véhicule", key: "vehicle", width: 38 },
    { header: "Unités livrées", key: "units", width: 18 },
    { header: "CA (MAD)", key: "revenue", width: 26 },
  ];
  byVehicle.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  byVehicle.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4ED8" },
  };
  payload.salesByVehicle.forEach((row) => byVehicle.addRow(row));

  const byRep = workbook.addWorksheet("Par commercial");
  byRep.columns = [
    { header: "Commercial", key: "name", width: 30 },
    { header: "Unités livrées", key: "units", width: 18 },
    { header: "CA (MAD)", key: "revenue", width: 24 },
    { header: "Taux de conversion (%)", key: "conversion", width: 24 },
  ];
  byRep.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  byRep.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4ED8" },
  };
  payload.salesBySalesperson.forEach((row) => byRep.addRow(row));

  const arrBuf = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}

export async function generateReportsPdf(payload: ReportExportPayload): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]);
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.043, 0.098, 0.173);
  const blue = rgb(0.114, 0.306, 0.847);
  const slate = rgb(0.39, 0.45, 0.55);
  const { width, height } = page.getSize();
  const margin = 42;

  page.drawRectangle({ x: 0, y: height - 80, width, height: 80, color: navy });
  page.drawText("RAPPORT DE PERFORMANCE COMMERCIALE", {
    x: margin,
    y: height - 38,
    size: 14,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(
    safe(`${payload.dealershipName}  |  Genere le ${formatDateFR(payload.generatedAt)}`),
    { x: margin, y: height - 58, size: 9, font: fontRegular, color: rgb(0.8, 0.86, 0.94) }
  );

  let y = height - 110;
  page.drawText("INDICATEURS CLES", { x: margin, y, size: 10, font: fontBold, color: blue });
  y -= 18;
  payload.kpis.forEach((k) => {
    page.drawText(safe(k.label), { x: margin, y, size: 9.5, font: fontRegular, color: slate });
    page.drawText(safe(k.value), { x: 320, y, size: 9.5, font: fontBold, color: navy });
    y -= 16;
  });

  y -= 16;
  page.drawText("VENTES PAR VEHICULE (LIVREES)", { x: margin, y, size: 10, font: fontBold, color: blue });
  y -= 18;
  payload.salesByVehicle.slice(0, 12).forEach((row) => {
    page.drawText(safe(row.vehicle).slice(0, 42), { x: margin, y, size: 9, font: fontRegular, color: navy });
    page.drawText(safe(`${row.units} unite(s)`), { x: 310, y, size: 9, font: fontRegular, color: slate });
    page.drawText(safe(formatMAD(row.revenue)), { x: 410, y, size: 9, font: fontBold, color: navy });
    y -= 15;
  });

  y -= 16;
  page.drawText("PERFORMANCE PAR COMMERCIAL", { x: margin, y, size: 10, font: fontBold, color: blue });
  y -= 18;
  payload.salesBySalesperson.slice(0, 12).forEach((row) => {
    page.drawText(safe(row.name).slice(0, 36), { x: margin, y, size: 9, font: fontRegular, color: navy });
    page.drawText(safe(`${row.units} livree(s)`), { x: 280, y, size: 9, font: fontRegular, color: slate });
    page.drawText(safe(`${row.conversion}% conv.`), { x: 350, y, size: 9, font: fontRegular, color: slate });
    page.drawText(safe(formatMAD(row.revenue)), { x: 430, y, size: 9, font: fontBold, color: navy });
    y -= 15;
  });

  page.drawText("Auto Hall CRM - Donnees issues en temps reel de la base Supabase.", {
    x: margin,
    y: 36,
    size: 8,
    font: fontRegular,
    color: slate,
  });

  return await doc.save();
}
