import { getOptionalUserContext } from "@/lib/auth/context";
import { getReportsAnalytics } from "@/lib/queries/reports";
import { ReportsView } from "@/components/rapports/reports-view";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const auth = await getOptionalUserContext();
  if (!auth.context) return null;

  const data = await getReportsAnalytics(auth.context.dealership.id);
  return <ReportsView data={data} />;
}
