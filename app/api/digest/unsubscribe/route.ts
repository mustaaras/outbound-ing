import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyDigestUnsubscribeToken } from "@/lib/outbound/weekly-digest";

export const dynamic = "force-dynamic";

function renderPage(title: string, body: string, appUrl: string): Response {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} — outbound.ing</title>
</head>
<body style="margin:0;padding:48px 16px;background:#f4f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#111113;">
  <div style="max-width:460px;margin:0 auto;background:#ffffff;border:1px solid #e2e2dd;padding:32px;">
    <div style="font-size:17px;font-weight:700;letter-spacing:-0.03em;margin-bottom:20px;">
      outbound<span style="color:#059669;">.ing</span>
    </div>
    <h1 style="margin:0 0 10px;font-size:20px;font-weight:700;color:#09090b;">${title}</h1>
    <p style="margin:0 0 24px;font-size:14px;line-height:1.6;color:#52525b;">${body}</p>
    <a href="${appUrl}/dashboard/billing" style="display:inline-block;background:#09090b;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;padding:10px 18px;">
      Manage Email Preferences
    </a>
  </div>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const uid = (url.searchParams.get("uid") || "").trim();
  const token = (url.searchParams.get("t") || "").trim();
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.AUTH_URL ||
    url.origin
  ).replace(/\/+$/, "");

  if (!verifyDigestUnsubscribeToken(uid, token)) {
    return NextResponse.json(
      { error: "Invalid or expired unsubscribe link." },
      { status: 400 }
    );
  }

  await db.user.updateMany({
    where: { id: uid },
    data: { weeklyDigestEnabled: false },
  });

  return renderPage(
    "Unsubscribed from weekly dispatch",
    "You will no longer receive the Monday weekly campaign summary. You can turn it back on anytime in Billing & Settings. Transactional emails (password resets, billing, and reply alerts) are unaffected.",
    appUrl
  );
}
