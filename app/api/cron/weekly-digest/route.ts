import { NextResponse } from "next/server";
import { runDueWeeklyDigests } from "@/lib/outbound/weekly-digest";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured." },
      { status: 500 }
    );
  }
  const authHeader = req.headers.get("authorization") || "";
  if (authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runDueWeeklyDigests({ ignoreScheduleWindow: true });
  return NextResponse.json(result);
}
