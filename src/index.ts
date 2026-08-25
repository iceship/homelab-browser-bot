// src/index.ts
import { BrowserlessClient } from "./browserless";
import { db, sendWebhook, log } from "./utils";
import { monitorNaverProduct } from "./tasks/naver";

const bot = new BrowserlessClient();

// 작업 1: 네이버 브랜드스토어 로그인 특가/쿠폰가 모니터링 (30분마다 실행)
const PEPSI_URL = "https://brand.naver.com/lottechilsung/products/10566042831";
async function taskMonitorNaverPepsi() {
  await monitorNaverProduct(PEPSI_URL, "pepsi_zero_355_48");
}

// 작업 2: 일반 웹사이트 변동 감지 (10분마다 실행)
async function monitorTargetSite() {
  const targetKey = "custom_product_target";
  const url = "https://news.ycombinator.com";

  try {
    log("Scraper", `🔍 [${targetKey}] HackerNews 상위 랭킹 확인 중...`);
    const data = await bot.scrape({
      url,
      elements: [{ selector: ".titleline > a" }],
    });

    const currentTop = data?.data?.[0]?.results?.[0]?.text?.trim() || "";
    if (!currentTop) {
      log("Scraper", `⚠️ [${targetKey}] 데이터를 가져오지 못했습니다.`);
      return;
    }

    const row = db.query("SELECT last_value FROM site_snapshots WHERE key = ?").get(targetKey) as { last_value: string } | null;

    if (!row) {
      db.run("INSERT INTO site_snapshots (key, last_value) VALUES (?, ?)", [targetKey, currentTop]);
      log("Scraper", `✨ [${targetKey}] 최초 스냅샷 등록: "${currentTop}"`);
    } else if (row.last_value !== currentTop) {
      log("Scraper", `🔔 [${targetKey}] 변동 감지! "${row.last_value}" ➡️ "${currentTop}"`);
      await sendWebhook(`🔔 **[신규 업데이트 감지]**\n${currentTop}`);
      db.run("UPDATE site_snapshots SET last_value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?", [currentTop, targetKey]);
    } else {
      log("Scraper", `✅ [${targetKey}] 최신 상태 유지 중: "${currentTop}"`);
    }
  } catch (err: any) {
    log("Scraper", `❌ [${targetKey}] 오류 발생: ${err.message}`);
  }
}

// 작업 3: 일일 대시보드 리포트 캡처 (매일 아침 8시 실행)
async function sendDailyReport() {
  try {
    log("Report", "📸 일일 대시보드 스크린샷 캡처 중...");
    const dashboardUrl = "https://example.com";
    const screenshotBuffer = await bot.screenshot({
      url: dashboardUrl,
      gotoOptions: { waitUntil: "networkidle0" },
      options: { fullPage: false },
    });

    await sendWebhook("📊 **[Daily Homelab Report]** 아침 인프라 현황 리포트입니다.", screenshotBuffer, "dashboard.png");
    log("Report", "✅ 일일 대시보드 리포트 전송 완료!");
  } catch (err: any) {
    log("Report", `❌ 리포트 오류: ${err.message}`);
  }
}

// Cron 스케줄러 등록
Bun.cron("*/30 * * * *", taskMonitorNaverPepsi); // 네이버 특가 30분 주기
Bun.cron("*/10 * * * *", monitorTargetSite);     // 일반 사이트 10분 주기
Bun.cron("0 8 * * *", sendDailyReport);          // 매일 오전 8:00

log("System", "🚀 Homelab Browser Bot 스케줄러가 시작되었습니다.");

// 봇 시작 시 즉시 1회 실행
(async () => {
  await taskMonitorNaverPepsi();
  //await monitorTargetSite();
})();

