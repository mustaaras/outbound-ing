import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthedUser } from "@/lib/auth-helper";
import { parseBulkDomains } from "@/lib/domain-parser";

export async function POST(req: Request) {
  try {
    const user = await getAuthedUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const rawText = typeof body?.text === "string" ? body.text : "";
    if (!rawText.trim()) {
      return NextResponse.json(
        { error: "Paste at least one domain name to import." },
        { status: 400 }
      );
    }

    const parsed = parseBulkDomains(rawText);
    if (parsed.domains.length === 0) {
      return NextResponse.json(
        {
          error: "No valid domain names found.",
          invalidLines: parsed.invalidLines,
        },
        { status: 400 }
      );
    }

    const existing = await db.portfolioDomain.findMany({
      where: { userId: user.id },
      select: { id: true, name: true, status: true, askingPrice: true, expiresAt: true },
    });
    const existingByName = new Map(
      existing.map((d) => [d.name.toLowerCase(), d])
    );

    let activeCount = existing.filter(
      (d) => d.status !== "delisted" && d.status !== "sold"
    ).length;
    let added = 0;
    let updated = 0;
    let skippedLimit = 0;

    for (const row of parsed.domains) {
      const ex = existingByName.get(row.name);
      if (ex) {
        const wasInactive = ex.status === "delisted" || ex.status === "sold";
        if (wasInactive && activeCount >= user.plan.maxDomains) {
          skippedLimit++;
          continue;
        }
        await db.portfolioDomain.update({
          where: { id: ex.id },
          data: {
            askingPrice: row.askingPrice ?? ex.askingPrice,
            expiresAt: row.expiresAt ?? ex.expiresAt,
            status: "active",
          },
        });
        if (wasInactive) activeCount++;
        updated++;
      } else {
        if (activeCount >= user.plan.maxDomains) {
          skippedLimit++;
          continue;
        }
        await db.portfolioDomain.create({
          data: {
            userId: user.id,
            name: row.name,
            askingPrice: row.askingPrice,
            expiresAt: row.expiresAt,
            source: "bulk",
            status: "active",
          },
        });
        activeCount++;
        added++;
      }
    }

    return NextResponse.json({
      success: true,
      added,
      updated,
      skippedLimit,
      duplicatesRemoved: parsed.duplicatesRemoved,
      invalidLines: parsed.invalidLines,
      maxDomains: user.plan.maxDomains,
    });
  } catch (err: unknown) {
    console.error("[Domains Bulk] Error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bulk import failed" },
      { status: 500 }
    );
  }
}
