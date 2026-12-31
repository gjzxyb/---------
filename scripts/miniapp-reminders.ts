import "dotenv/config";
import { setTimeout } from "node:timers/promises";

import { prisma } from "../lib/db";
import { dispatchReminders } from "../lib/miniapp/reminders";

let stopping = false;
process.on("SIGINT", () => {
  stopping = true;
});
process.on("SIGTERM", () => {
  stopping = true;
});

async function main() {
  do {
    try {
      console.log(
        JSON.stringify({
          time: new Date().toISOString(),
          ...(await dispatchReminders()),
        }),
      );
    } catch {
      console.error("评教提醒执行失败，请检查数据库、微信权限和配置。");
      if (process.argv.includes("--once")) process.exitCode = 1;
    }
    if (process.argv.includes("--once")) break;
    for (let seconds = 0; seconds < 60 && !stopping; seconds++)
      await setTimeout(1000);
  } while (!stopping);
}

main().finally(() => prisma.$disconnect());
