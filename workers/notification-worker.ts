import { dispatchPendingNotificationJobs } from "../src/lib/notifications";

try {
  process.loadEnvFile?.(".env");
} catch {
  // Ignore if .env is omitted in hosted environment
}

const POLL_INTERVAL_MS = 15_000;

async function tick() {
  try {
    const result = await dispatchPendingNotificationJobs(50);
    if (result.processed > 0) {
      console.log(
        `[notification-worker] processed=${result.processed} sent=${result.sent} failed=${result.failed}`
      );
    }
  } catch (err) {
    console.error("[notification-worker] error:", err);
  }
}

async function main() {
  console.log("[notification-worker] Started TWS Calendar notification dispatcher.");
  await tick();
  setInterval(() => {
    void tick();
  }, POLL_INTERVAL_MS);
}

void main();
