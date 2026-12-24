import { startRuntime } from "./runtime";

async function main(): Promise<void> {
  const runtime = await startRuntime(process.env);
  let shuttingDown = false;

  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    try {
      await runtime.stop();
      process.exit(0);
    } catch (error) {
      process.stderr.write(
        `${JSON.stringify({
          level: "error",
          event: "shutdown_failed",
          signal,
          message: error instanceof Error ? error.message : String(error),
        })}\n`,
      );
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
}

main().catch((error) => {
  process.stderr.write(
    `${JSON.stringify({
      level: "error",
      event: "startup_failed",
      message: error instanceof Error ? error.message : String(error),
    })}\n`,
  );
  process.exit(1);
});
