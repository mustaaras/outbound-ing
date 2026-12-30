import { processTick, type ProcessTickResult } from "@/lib/outbound/processor";
import { maybeRunWeeklyDigests } from "@/lib/outbound/weekly-digest";

const ACTIVE_INTERVAL_MS = 2_000;
const IDLE_INTERVAL_MS = 30_000;
const ERROR_INTERVAL_MS = 60_000;
const DEFAULT_BATCH_SIZE = Math.max(
  1,
  Math.min(20, Number(process.env.OUTBOUND_BATCH_SIZE) || 5)
);

interface WorkerState {
  started: boolean;
  stopped: boolean;
  isTickInFlight: boolean;
  pendingWakeup: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  lastTickAt: string | null;
  lastResult: ProcessTickResult["status"] | "error" | null;
  lastMessage: string | null;
  intervalMs: number;
}

const globalForWorker = globalThis as unknown as {
  __outboundingWorker?: WorkerState;
};

function getState(): WorkerState {
  if (!globalForWorker.__outboundingWorker) {
    globalForWorker.__outboundingWorker = {
      started: false,
      stopped: false,
      isTickInFlight: false,
      pendingWakeup: false,
      timer: null,
      lastTickAt: null,
      lastResult: null,
      lastMessage: null,
      intervalMs: IDLE_INTERVAL_MS,
    };
  }
  return globalForWorker.__outboundingWorker;
}

function scheduleNext(delayMs: number) {
  const state = getState();
  if (state.stopped) return;
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  state.intervalMs = delayMs;
  state.timer = setTimeout(() => {
    state.timer = null;
    void runCycle();
  }, delayMs);
  if (typeof state.timer.unref === "function") {
    state.timer.unref();
  }
}

async function runCycle(): Promise<void> {
  const state = getState();
  if (state.stopped || state.isTickInFlight) return;
  if (process.env.OUTBOUND_WORKER_DISABLED === "true") return;

  state.isTickInFlight = true;
  try {
    void maybeRunWeeklyDigests().catch((err) =>
      console.error("[Weekly Digest] Check failed:", err)
    );
    const res = await processTick(DEFAULT_BATCH_SIZE);
    state.lastTickAt = new Date().toISOString();
    state.lastResult = res.status;
    state.lastMessage =
      res.message || `${res.actions?.length || 0} action(s) processed`;
    const nextDelay =
      res.status === "processed"
        ? ACTIVE_INTERVAL_MS
        : (res.retryAfterMs ?? IDLE_INTERVAL_MS);
    if (state.pendingWakeup) {
      state.pendingWakeup = false;
      scheduleNext(250);
    } else {
      scheduleNext(nextDelay);
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[Outbound Worker] Tick failed:", msg);
    state.lastTickAt = new Date().toISOString();
    state.lastResult = "error";
    state.lastMessage = msg;
    if (state.pendingWakeup) {
      state.pendingWakeup = false;
      scheduleNext(250);
    } else {
      scheduleNext(ERROR_INTERVAL_MS);
    }
  } finally {
    state.isTickInFlight = false;
  }
}

export function startOutboundWorker(): void {
  if (process.env.OUTBOUND_WORKER_DISABLED === "true") return;
  const state = getState();
  if (state.started) return;
  state.started = true;
  state.stopped = false;
  console.log("[outbound.ing Worker] Started 24/7 background loop.");
  scheduleNext(5_000);
}

export function pauseOutboundWorker(): void {
  const state = getState();
  state.stopped = true;
  if (state.timer) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  state.lastMessage = "Paused manually from Admin Portal.";
}

export function resumeOutboundWorker(): void {
  if (process.env.OUTBOUND_WORKER_DISABLED === "true") return;
  const state = getState();
  state.stopped = false;
  if (!state.started) {
    startOutboundWorker();
    return;
  }
  state.lastMessage = "Resumed manually from Admin Portal.";
  scheduleNext(500);
}

export function triggerWorkerNow(): void {
  if (process.env.OUTBOUND_WORKER_DISABLED === "true") return;
  const state = getState();
  if (!state.started) {
    startOutboundWorker();
  }
  if (state.isTickInFlight) {
    state.pendingWakeup = true;
    return;
  }
  scheduleNext(250);
}

export interface WorkerStatusSnapshot {
  running: boolean;
  disabled: boolean;
  isTickInFlight: boolean;
  lastTickAt: string | null;
  lastResult: ProcessTickResult["status"] | "error" | null;
  lastMessage: string | null;
  intervalMs: number;
}

export function getWorkerStatus(): WorkerStatusSnapshot {
  const state = getState();
  const disabled = process.env.OUTBOUND_WORKER_DISABLED === "true";
  return {
    running: state.started && !state.stopped && !disabled,
    disabled,
    isTickInFlight: state.isTickInFlight,
    lastTickAt: state.lastTickAt,
    lastResult: state.lastResult,
    lastMessage: state.lastMessage,
    intervalMs: state.intervalMs,
  };
}
