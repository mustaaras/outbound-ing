import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "outbound.ing — Autonomous Domain Outbound on Autopilot";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#09090b",
          backgroundImage:
            "radial-gradient(circle at 82% 20%, rgba(16, 185, 129, 0.22) 0%, rgba(9, 9, 11, 0) 48%), radial-gradient(circle at 12% 90%, rgba(13, 148, 136, 0.14) 0%, rgba(9, 9, 11, 0) 45%)",
          padding: "64px 72px",
          color: "#fafafa",
          fontFamily: "sans-serif",
        }}
      >
        {/* Top brand bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <svg
              width="56"
              height="56"
              viewBox="0 0 512 512"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <path
                d="M 355.4 232.6 A 124 124 0 1 1 285.4 162.6"
                stroke="#f4f4f5"
                strokeWidth="66"
                fill="none"
              />
              <path
                d="M 332 84 H 434 V 186 A 157 157 0 0 0 332 84 Z"
                fill="#10b981"
              />
            </svg>
            <div
              style={{
                display: "flex",
                fontSize: "38px",
                fontWeight: 700,
                letterSpacing: "-0.03em",
              }}
            >
              <span>outbound</span>
              <span style={{ color: "#10b981" }}>.ing</span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 20px",
              borderRadius: "9999px",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              backgroundColor: "rgba(16, 185, 129, 0.12)",
              color: "#34d399",
              fontSize: "20px",
              fontWeight: 600,
            }}
          >
            0% Commission · Direct Mailbox Outreach
          </div>
        </div>

        {/* Main headline */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "22px",
            maxWidth: "960px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "68px",
              fontWeight: 800,
              lineHeight: 1.06,
              letterSpacing: "-0.04em",
              color: "#ffffff",
            }}
          >
            Autonomous Domain Outbound on Autopilot
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "28px",
              lineHeight: 1.35,
              color: "#a1a1aa",
              fontWeight: 400,
            }}
          >
            8-Scope Buyer Discovery · Verified Emails · 24/7 Portfolio Autopilot
          </div>
        </div>

        {/* Bottom footer bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            paddingTop: "28px",
            borderTop: "1px solid rgba(255, 255, 255, 0.12)",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "22px",
              color: "#d4d4d8",
              fontWeight: 500,
            }}
          >
            Free $0 · Starter $5/mo · Pro $12/mo · 0% Commission
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "22px",
              color: "#10b981",
              fontWeight: 700,
            }}
          >
            outbound.ing
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
