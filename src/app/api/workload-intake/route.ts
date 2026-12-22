import { handleWorkloadIntakeRequest } from "@/lib/ai/intake-handler";

export async function POST(request: Request) {
  return handleWorkloadIntakeRequest(request);
}
