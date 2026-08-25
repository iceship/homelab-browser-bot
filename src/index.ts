// src/index.ts
import { BrowserlessClient } from "./browserless";
import { db, sendWebhook } from "./utils";

const bot = new BrowserlessClient();

// 작업 1: SPA/동적 웹사이트 변동 감지 (10분마다 실행)
async function monitorTargetSite() {
  const targetKey = "custom_product_target";
  const url = "https://news.ycombinator.com"; // 예시 대상 사이트

  try {
    const data = await bot.scrape({
      url,
      elements: [{ selector: ".titleline > a" }],
    });

    const currentTop = data?.data?.[0]?.results?.[0]?.text?.trim() || "";
    if (!currentTop) return;

    const row = db.query("SELECT last_value FROM site_snapshots WHERE key = ?").get(targetKey) as { last_value: string } | null;

    if (!row) {
      db.run("INSERT INTO site_snapshots (key, last_value) VALUES (?, ?)", [targetKey, currentTop]);
      console.log(`[Init] Snapshot set: ${currentTop}`);
    } else if (row.last_value !== currentTop) {
      await sendWebhook(`🔔 **[신규 업데이트 감지]**\n${currentTop}`);
      db.run("UPDATE site_snapshots SET last_value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?", [currentTop, targetKey]);
      console.log(`[Updated] New: ${currentTop}`);
    }
  } catch (err) {
    console.error("[Monitor Error]:", err);
  }
}

// 작업 2: 일일 대시보드 리포트 캡처 (매일 아침 8시 실행)
async function sendDailyReport() {
  try {
    const dashboardUrl = "https://example.com"; // Grafana 또는 Uptime 대시보드 URL
    const screenshotBuffer = await bot.screenshot({
      url: dashboardUrl,
      gotoOptions: { waitUntil: "networkidle0" },
      options: { fullPage: false },
    });

    await sendWebhook("📊 **[Daily Homelab Report]** 아침 인프라 현황 리포트입니다.", screenshotBuffer, "dashboard.png");
  } catch (err) {
    console.error("[Report Error]:", err);
  }
}

// Cron 스케줄러 등록
Bun.cron("*/10 * * * *", monitorTargetSite); // 10분 주기
Bun.cron("0 8 * * *", sendDailyReport);       // 매일 오전 8:00

console.log("🚀 Homelab Browser Bot started with Bun.cron");

// 즉시 1회 실행 확인
monitorTargetSite();
