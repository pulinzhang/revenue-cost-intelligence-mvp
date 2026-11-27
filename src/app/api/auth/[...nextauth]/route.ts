import NextAuth from "next-auth";
import type { NextRequest } from "next/server";
import { getAuthOptions } from "@/lib/auth";

type RouteContext = { params: Promise<{ nextauth: string[] }> };

async function handler(req: NextRequest, context: RouteContext) {
  const fromContext = context?.params ? await context.params : undefined;
  const fromPath =
    new URL(req.url).pathname.split("/api/auth/")[1]?.split("/").filter(Boolean) ?? [];
  const params =
    fromContext?.nextauth?.length ? fromContext : { nextauth: fromPath };

  return NextAuth(req, { params }, getAuthOptions());
}

export { handler as GET, handler as POST };
