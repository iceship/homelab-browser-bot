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

export async function sendWebhook(content: string, fileBuffer?: ArrayBuffer, filename = "snapshot.png") {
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
