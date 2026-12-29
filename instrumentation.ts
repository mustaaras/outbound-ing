export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build" &&
    process.env.DATABASE_URL &&
    !process.env.DATABASE_URL.includes("placeholder")
  ) {
    const { startOutboundWorker } = await import("@/lib/outbound/worker");
    startOutboundWorker();
  }
}
