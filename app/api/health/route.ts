import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getWorkerStatus } from "@/lib/outbound/worker";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({
      ok: true,
      service: "outbound.ing",
      worker: getWorkerStatus(),
      timestamp: new Date().toISOString(),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Database unreachable",
      },
      { status: 500 }
    );
  }
}
