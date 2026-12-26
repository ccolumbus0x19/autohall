import { NextResponse } from "next/server";
import { getOptionalUserContext } from "@/lib/auth/context";
import { getReportsAnalytics } from "@/lib/queries/reports";
import { generateReportsExcel, generateReportsPdf } from "@/lib/exports/report-exports";
import { formatMAD } from "@/lib/domain/formatters";

export async function GET(request: Request) {
  const auth = await getOptionalUserContext();
  if (!auth.context) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const fmt = searchParams.get("format") === "pdf" ? "pdf" : "xlsx";
  const analytics = await getReportsAnalytics(auth.context.dealership.id);

  const payload = {
    dealershipName: auth.context.dealership.name,
    generatedAt: new Date().toISOString(),
    kpis: [
      { label: "Total prospects", value: String(analytics.totalLeads) },
      { label: "Taux de conversion", value: `${analytics.conversionRate} %` },
      { label: "Véhicules livrés (ventes finalisées)", value: String(analytics.deliveredUnits) },
      { label: "Chiffre d'affaires livré", value: formatMAD(analytics.deliveredRevenue) },
      { label: "Délai moyen de clôture", value: `${analytics.avgCloseDays} jours` },
      { label: "Taux de relances réalisées", value: `${analytics.followUpCompletionRate} %` },
      { label: "Opportunités perdues", value: String(analytics.lostLeads) },
    ],
    salesByMonth: analytics.salesByMonth,
    salesByVehicle: analytics.salesByVehicle,
    salesBySalesperson: analytics.salesBySalesperson,
  };

  if (fmt === "pdf") {
    const bytes = await generateReportsPdf(payload);
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="rapport-auto-hall.pdf"',
        "Cache-Control": "no-store",
      },
    });
  }

  const xlsxBuffer = await generateReportsExcel(payload);
  return new NextResponse(new Uint8Array(xlsxBuffer), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="rapport-auto-hall.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
