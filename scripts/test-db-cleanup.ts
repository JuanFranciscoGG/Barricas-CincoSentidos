// Drops leftover test schemas (`test_<unix seconds>_<hex>`) that a crashed or killed test run left behind.
// Only exact test-schema names are touched, never public/auth/storage.
//   npm run test:cleanup            → older than 2 h (safe while tests are running)
//   npm run test:cleanup -- --now   → all of them (only when no test run is in progress)
import { STALE_AFTER_MS, sweepStaleTestSchemas } from "../src/lib/test-db";

const now = process.argv.includes("--now");
sweepStaleTestSchemas(now ? -1 : STALE_AFTER_MS)
  .then((dropped) => console.log(dropped.length ? `Dropped: ${dropped.join(", ")}` : "No leftover test schemas."))
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
