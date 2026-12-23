import { handleCreateReportRequest } from "@/lib/reports/reports-handler";

export async function POST(request: Request) {
  return handleCreateReportRequest(request);
}
