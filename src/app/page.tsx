import { redirect } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export default async function Home() {
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.id) redirect("/dashboard");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.includes("server configuration")) throw error;
  }
  redirect("/login");
}
