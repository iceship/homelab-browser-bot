import { existsSync, mkdirSync } from "node:fs";
import { Database } from "bun:sqlite";

if (!existsSync("./data")) {
  mkdirSync("./data", { recursive: true });
}

export const db = new Database("./data/homelab.db");

// 테이블 초기화
db.run(`
  CREATE TABLE IF NOT EXISTS site_snapshots (
    key TEXT PRIMARY KEY,
    last_value TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

export const DEFAULT_USER_AGENT =
  process.env.USER_AGENT ||
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36";

db.run(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

export function getSetting(key: string): string | null {
  const row = db.query("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | null;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  db.run(
    "INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP",
    [key, value]
  );
}

export function getNaverCookies(): Array<{ name: string; value: string; domain: string; path: string }> {
  // 1. DB에서 저장된 쿠키 우선 확인
  const dbCookiesJson = getSetting("naver_cookies");
  if (dbCookiesJson) {
    try {
      const parsed = JSON.parse(dbCookiesJson);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (_) {}
  }

  // 2. 환경변수 확인
  const nidAut = process.env.NAVER_NID_AUT;
  const nidSes = process.env.NAVER_NID_SES;
  if (nidAut && nidSes) {
    return [
      { name: "NID_AUT", value: nidAut, domain: ".naver.com", path: "/" },
      { name: "NID_SES", value: nidSes, domain: ".naver.com", path: "/" },
    ];
  }

  return [];
}

export async function sendWebhook(
  content: string,
  fileBuffer?: ArrayBuffer | Uint8Array | Buffer,
  filename = "snapshot.png"
) {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!webhookUrl) {
    console.log("[Webhook Log]:", content);
    return;
  }

  if (fileBuffer) {
    const formData = new FormData();
    formData.append("payload_json", JSON.stringify({ content }));
    formData.append("file", new Blob([fileBuffer], { type: "image/png" }), filename);

    await fetch(webhookUrl, {
      method: "POST",
      body: formData,
    });
  } else {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
  }
}

export function log(tag: string, message: string) {
  const time = new Date().toLocaleTimeString("ko-KR", { hour12: false });
  console.log(`[${time}] [${tag}] ${message}`);
}
