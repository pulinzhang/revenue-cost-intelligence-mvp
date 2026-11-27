import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSession } from "next-auth/next";
import { getAuthOptions } from "@/lib/auth";
import { handleApiError, unauthorized } from "@/lib/errors";
import { fetchDashboardSummary } from "@/lib/services/dashboard.service";
import { validate } from "@/lib/validate";

export async function GET(req: Request) {
  try {
    const session = await getServerSession(getAuthOptions());
    if (!session?.user?.id) unauthorized();

    const { searchParams } = new URL(req.url);
    const params = validate(
      z.object({
        startDate: z.string().optional(),
        endDate: z.string().optional(),
        region: z.string().optional(),
        shopId: z.string().optional(),
      }),
      {
        startDate: searchParams.get("startDate") ?? undefined,
        endDate: searchParams.get("endDate") ?? undefined,
        region: searchParams.get("region") ?? undefined,
        shopId: searchParams.get("shopId") ?? undefined,
      },
      "Invalid params",
    );

    const summary = await fetchDashboardSummary(params);

    return NextResponse.json({ summary });
  } catch (error) {
    return handleApiError(error);
  }
}
