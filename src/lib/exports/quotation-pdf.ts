import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  FUEL_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  QUOTATION_ITEM_TYPE_LABELS,
  QUOTATION_STATUS_LABELS,
  TRANSMISSION_LABELS,
} from "@/lib/constants";
import { formatDateFR, formatMAD, formatMoroccanPhone } from "@/lib/domain/formatters";
import type { Dealership, Quotation } from "@/types/database";

// StandardFonts de pdf-lib utilise WinAnsi — nettoyer tout caractère non supporté
function safeText(input: string | number | null | undefined): string {
  return String(input ?? "")
    .replace(/[\u202f\u00a0]/g, " ")
    .replace(/[—–]/g, "-")
    .replace(/[’‘]/g, "'")
    .replace(/[«»]/g, '"')
    .replace(/[^\x20-\xFF]/g, "");
}

export async function generateQuotationPdf(
  quotation: Quotation,
  dealership: Dealership
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595.28, 841.89]); // A4
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(0.043, 0.098, 0.173); // #0B192C
  const blue = rgb(0.114, 0.306, 0.847); // #1D4ED8
  const slate = rgb(0.39, 0.45, 0.55);
  const lightBg = rgb(0.957, 0.965, 0.976);
  const border = rgb(0.886, 0.91, 0.94);

  const { width, height } = page.getSize();
  const margin = 42;
  let y = height - margin;

  // Bandeau supérieur bleu marine
  page.drawRectangle({
    x: 0,
    y: height - 92,
    width,
    height: 92,
    color: navy,
  });
  page.drawText(safeText(dealership.name.toUpperCase()), {
    x: margin,
    y: height - 42,
    size: 16,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(
    safeText(
      `${dealership.city}${dealership.address ? ` - ${dealership.address}` : ""}`
    ),
    {
      x: margin,
      y: height - 60,
      size: 9,
      font: fontRegular,
      color: rgb(0.8, 0.85, 0.92),
    }
  );
  if (dealership.phone || dealership.email) {
    page.drawText(
      safeText(
        [
          dealership.phone ? `Tel: ${formatMoroccanPhone(dealership.phone)}` : "",
          dealership.email ?? "",
        ]
          .filter(Boolean)
          .join("  |  ")
      ),
      {
        x: margin,
        y: height - 74,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.75, 0.82, 0.9),
      }
    );
  }

  page.drawText("OFFRE COMMERCIALE / DEVIS", {
    x: width - margin - 185,
    y: height - 42,
    size: 12,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(safeText(`Ref : ${quotation.reference} (Rev. ${quotation.revision})`), {
    x: width - margin - 185,
    y: height - 60,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.82, 0.88, 0.96),
  });
  page.drawText(
    safeText(`Statut : ${QUOTATION_STATUS_LABELS[quotation.status]}`),
    {
      x: width - margin - 185,
      y: height - 74,
      size: 9,
      font: fontRegular,
      color: rgb(0.82, 0.88, 0.96),
    }
  );

  y = height - 118;

  // Blocs Client / Informations devis
  const colW = (width - margin * 2 - 16) / 2;
  page.drawRectangle({
    x: margin,
    y: y - 92,
    width: colW,
    height: 92,
    color: lightBg,
    borderColor: border,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: margin + colW + 16,
    y: y - 92,
    width: colW,
    height: 92,
    color: lightBg,
    borderColor: border,
    borderWidth: 1,
  });

  page.drawText("CLIENT", {
    x: margin + 12,
    y: y - 18,
    size: 8.5,
    font: fontBold,
    color: blue,
  });
  const cust = quotation.customer;
  const custLines = [
    cust?.full_name ?? "Client",
    cust?.company_name ? `Societe : ${cust.company_name}` : "",
    cust?.phone ? `Tel : ${formatMoroccanPhone(cust.phone)}` : "",
    cust?.email ? `Email : ${cust.email}` : "",
    cust?.city ? `Ville : ${cust.city}` : "",
    cust?.cin ? `CIN : ${cust.cin}` : "",
  ].filter(Boolean);
  custLines.slice(0, 5).forEach((line, idx) => {
    page.drawText(safeText(line), {
      x: margin + 12,
      y: y - 34 - idx * 12,
      size: 9,
      font: idx === 0 ? fontBold : fontRegular,
      color: navy,
    });
  });

  const rightX = margin + colW + 28;
  page.drawText("INFORMATIONS DE L'OFFRE", {
    x: rightX,
    y: y - 18,
    size: 8.5,
    font: fontBold,
    color: blue,
  });
  const metaLines = [
    `Date d'emission : ${formatDateFR(quotation.created_at)}`,
    `Valable jusqu'au : ${formatDateFR(quotation.valid_until)}`,
    `Mode de paiement : ${PAYMENT_METHOD_LABELS[quotation.payment_method]}`,
    `Conseiller : ${quotation.salesperson?.full_name ?? "Equipe commerciale"}`,
  ];
  metaLines.forEach((line, idx) => {
    page.drawText(safeText(line), {
      x: rightX,
      y: y - 34 - idx * 14,
      size: 9,
      font: fontRegular,
      color: navy,
    });
  });

  y -= 116;

  // Section Véhicule
  page.drawText("VEHICULE PROPOSE", {
    x: margin,
    y,
    size: 10,
    font: fontBold,
    color: navy,
  });
  y -= 10;
  page.drawLine({
    start: { x: margin, y },
    end: { x: width - margin, y },
    thickness: 1.5,
    color: blue,
  });
  y -= 18;

  const v = quotation.vehicle;
  const vTitle = v ? `${v.brand} ${v.model} - ${v.version} (${v.model_year})` : "Vehicule";
  page.drawText(safeText(vTitle), {
    x: margin,
    y,
    size: 12,
    font: fontBold,
    color: navy,
  });
  y -= 16;
  const vSpecs = [
    v ? `Motorisation : ${FUEL_TYPE_LABELS[v.fuel_type]}` : "",
    v ? `Boite : ${TRANSMISSION_LABELS[v.transmission]}` : "",
    v?.engine ? `Moteur : ${v.engine}` : "",
    v?.horsepower ? `Puissance : ${v.horsepower} ch` : "",
    v?.exterior_color ? `Couleur ext. : ${v.exterior_color}` : "",
  ]
    .filter(Boolean)
    .join("  |  ");
  page.drawText(safeText(vSpecs), {
    x: margin,
    y,
    size: 8.5,
    font: fontRegular,
    color: slate,
  });

  y -= 28;

  // Tableau des lignes
  const tableW = width - margin * 2;
  page.drawRectangle({
    x: margin,
    y: y - 24,
    width: tableW,
    height: 24,
    color: navy,
  });
  page.drawText("DESCRIPTION", { x: margin + 10, y: y - 16, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("TYPE", { x: margin + 270, y: y - 16, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("QTE", { x: margin + 370, y: y - 16, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  page.drawText("MONTANT (MAD)", { x: width - margin - 95, y: y - 16, size: 8.5, font: fontBold, color: rgb(1, 1, 1) });
  y -= 24;

  const drawRow = (label: string, type: string, qty: string, amount: string, isDiscount = false) => {
    y -= 24;
    page.drawRectangle({
      x: margin,
      y,
      width: tableW,
      height: 24,
      color: rgb(1, 1, 1),
      borderColor: border,
      borderWidth: 0.5,
    });
    page.drawText(safeText(label).slice(0, 48), {
      x: margin + 10,
      y: y + 8,
      size: 9,
      font: fontRegular,
      color: navy,
    });
    page.drawText(safeText(type), {
      x: margin + 270,
      y: y + 8,
      size: 8.5,
      font: fontRegular,
      color: slate,
    });
    page.drawText(safeText(qty), {
      x: margin + 375,
      y: y + 8,
      size: 9,
      font: fontRegular,
      color: navy,
    });
    page.drawText(safeText(amount), {
      x: width - margin - 95,
      y: y + 8,
      size: 9,
      font: fontBold,
      color: isDiscount ? rgb(0.06, 0.5, 0.28) : navy,
    });
  };

  drawRow(vTitle, "Vehicule", "1", formatMAD(quotation.vehicle_price));

  for (const item of quotation.items ?? []) {
    drawRow(
      item.label,
      QUOTATION_ITEM_TYPE_LABELS[item.item_type] ?? item.item_type,
      String(item.quantity),
      formatMAD(item.line_total)
    );
  }

  if (Number(quotation.fees_amount) > 0 && !(quotation.items ?? []).some((i) => i.item_type === "fee")) {
    drawRow("Frais additionnels et mise a la route", "Frais", "1", formatMAD(quotation.fees_amount));
  }

  if (Number(quotation.discount_amount) > 0) {
    drawRow("Remise commerciale accordee", "Remise", "1", `- ${formatMAD(quotation.discount_amount)}`, true);
  }

  y -= 28;

  // Bloc Total
  const totalBoxW = 240;
  page.drawRectangle({
    x: width - margin - totalBoxW,
    y: y - 54,
    width: totalBoxW,
    height: 54,
    color: lightBg,
    borderColor: blue,
    borderWidth: 1.5,
  });
  page.drawText("TOTAL NET TTC (MAD)", {
    x: width - margin - totalBoxW + 14,
    y: y - 20,
    size: 8.5,
    font: fontBold,
    color: slate,
  });
  page.drawText(safeText(formatMAD(quotation.total_price, true)), {
    x: width - margin - totalBoxW + 14,
    y: y - 42,
    size: 16,
    font: fontBold,
    color: navy,
  });

  // Détails de financement éventuels
  const fin = quotation.financing_details;
  if (fin && (fin.down_payment || fin.duration_months || fin.monthly_estimate)) {
    page.drawText("SIMULATION DE FINANCEMENT (INDICATIVE)", {
      x: margin,
      y: y - 16,
      size: 8.5,
      font: fontBold,
      color: blue,
    });
    const finLines = [
      fin.provider ? `Organisme : ${fin.provider}` : "",
      fin.down_payment !== undefined ? `Apport : ${formatMAD(fin.down_payment)}` : "",
      fin.duration_months ? `Duree : ${fin.duration_months} mois` : "",
      fin.monthly_estimate ? `Mensualite estimee : ${formatMAD(fin.monthly_estimate)}` : "",
    ].filter(Boolean);
    finLines.forEach((line, idx) => {
      page.drawText(safeText(line), {
        x: margin,
        y: y - 30 - idx * 12,
        size: 8.5,
        font: fontRegular,
        color: navy,
      });
    });
  }

  y -= 86;

  if (quotation.notes) {
    page.drawText("NOTES & CONDITIONS", {
      x: margin,
      y,
      size: 9,
      font: fontBold,
      color: navy,
    });
    y -= 14;
    const noteText = safeText(quotation.notes).slice(0, 320);
    page.drawText(noteText, {
      x: margin,
      y,
      size: 8.5,
      font: fontRegular,
      color: slate,
      maxWidth: tableW,
      lineHeight: 12,
    });
  }

  // Pied de page légal
  page.drawLine({
    start: { x: margin, y: 60 },
    end: { x: width - margin, y: 60 },
    thickness: 0.75,
    color: border,
  });
  page.drawText(
    safeText(
      `Offre valable jusqu'au ${formatDateFR(quotation.valid_until)}. Document genere par Auto Hall CRM. Les tarifs et disponibilites sont sujets a confirmation finale.`
    ),
    { x: margin, y: 44, size: 7.5, font: fontRegular, color: slate }
  );
  if (dealership.tax_id || dealership.rc_number) {
    page.drawText(
      safeText(
        [
          dealership.tax_id ? `ICE/IF : ${dealership.tax_id}` : "",
          dealership.rc_number ? `RC : ${dealership.rc_number}` : "",
        ]
          .filter(Boolean)
          .join("  |  ")
      ),
      { x: margin, y: 31, size: 7.5, font: fontRegular, color: slate }
    );
  }

  return await doc.save();
}
