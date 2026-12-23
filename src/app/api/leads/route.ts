import { handleLeadSubmissionRequest } from "@/lib/leads/leads-handler";

export async function POST(request: Request) {
  return handleLeadSubmissionRequest(request);
}
