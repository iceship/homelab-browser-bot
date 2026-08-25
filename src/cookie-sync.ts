// src/cookie-sync.ts
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { setSetting } from "./utils";

const CDP_PORT = process.env.CHROME_DEBUG_PORT || "9222";
const CDP_HOST = process.env.CHROME_DEBUG_HOST || "127.0.0.1";

interface ChromeCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires?: number;
  httpOnly?: boolean;
  secure?: boolean;
}

export async function syncCookiesFromChrome(): Promise<{ NID_AUT?: string; NID_SES?: string }> {
  console.log(`\n🔍 Connecting to Chrome Remote Debugging at http://${CDP_HOST}:${CDP_PORT}...`);

  let versionData: { webSocketDebuggerUrl?: string };
  try {
    const res = await fetch(`http://${CDP_HOST}:${CDP_PORT}/json/version`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    versionData = (await res.json()) as { webSocketDebuggerUrl?: string };
  } catch (err: any) {
    console.error(`\n❌ [연결 실패] 크롬 원격 디버깅 포트에 연결할 수 없습니다 (${err.message}).`);
    console.log(`\n💡 크롬을 디버깅 모드로 먼저 실행해 주세요:`);
    console.log(`   /Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=${CDP_PORT} &\n`);
    throw new Error("Chrome CDP not reachable");
  }

  if (!versionData.webSocketDebuggerUrl) {
    throw new Error("No webSocketDebuggerUrl returned from Chrome");
  }

  const ws = new WebSocket(versionData.webSocketDebuggerUrl);

  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = (e) => reject(new Error("WebSocket connection error"));
  });

  // Storage.getCookies 호출
  const cookies = await new Promise<ChromeCookie[]>((resolve, reject) => {
    const timeout = setTimeout(() => {
      ws.close();
      reject(new Error("Timeout waiting for Chrome cookies"));
    }, 5000);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data.toString());
        if (msg.id === 100) {
          clearTimeout(timeout);
          ws.close();
          resolve(msg.result?.cookies || []);
        }
      } catch (e) {
        clearTimeout(timeout);
        ws.close();
        reject(e);
      }
    };

    ws.send(
      JSON.stringify({
        id: 100,
        method: "Storage.getCookies",
      })
    );
  });

  // 네이버 로그인 쿠키 필터링
  const naverCookies = cookies.filter(
    (c) =>
      c.domain.includes("naver.com") &&
      (c.name === "NID_AUT" || c.name === "NID_SES")
  );

  const nidAut = naverCookies.find((c) => c.name === "NID_AUT")?.value;
  const nidSes = naverCookies.find((c) => c.name === "NID_SES")?.value;

  if (!nidAut || !nidSes) {
    console.warn("\n⚠️ 크롬에서 NID_AUT 또는 NID_SES 쿠키를 찾지 못했습니다. 크롬에서 naver.com에 로그인되어 있는지 확인해 주세요.");
    return {};
  }

  // 1. SQLite settings 테이블에 저장
  const cookiePayload = [
    { name: "NID_AUT", value: nidAut, domain: ".naver.com", path: "/" },
    { name: "NID_SES", value: nidSes, domain: ".naver.com", path: "/" },
  ];
  setSetting("naver_cookies", JSON.stringify(cookiePayload));

  // 2. .env 파일 갱신
  updateEnvFile({ NAVER_NID_AUT: nidAut, NAVER_NID_SES: nidSes });

  console.log("\n✅ [성공] 크롬에서 네이버 로그인 쿠키 동기화 완료!");
  console.log(`   - NID_AUT: ${nidAut.slice(0, 15)}... (총 ${nidAut.length}자)`);
  console.log(`   - NID_SES: ${nidSes.slice(0, 15)}... (총 ${nidSes.length}자)`);
  console.log("   - SQLite 및 .env 파일에 안전하게 저장되었습니다.\n");

  return { NID_AUT: nidAut, NID_SES: nidSes };
}

function updateEnvFile(updates: Record<string, string>) {
  const envPath = "./.env";
  let content = existsSync(envPath) ? readFileSync(envPath, "utf-8") : "";

  for (const [key, val] of Object.entries(updates)) {
    const regex = new RegExp(`^${key}=.*$`, "m");
    if (regex.test(content)) {
      content = content.replace(regex, `${key}="${val}"`);
    } else {
      content += `\n${key}="${val}"`;
    }
  }

  writeFileSync(envPath, content.trim() + "\n", "utf-8");
}

// 직접 실행 시
if (import.meta.main) {
  syncCookiesFromChrome().catch(() => process.exit(1));
}
