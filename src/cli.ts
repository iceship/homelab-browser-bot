// src/cli.ts

import { writeFileSync } from "node:fs";
import { BrowserlessClient } from "./browserless";
import { NAVER_PRODUCTS } from "./config";
import { syncCookiesFromChrome } from "./cookie-sync";
import { checkNaverProduct } from "./tasks/naver";
import { db, getNaverCookies, getSetting, sendWebhook } from "./utils";

const bot = new BrowserlessClient();
const args = process.argv.slice(2);
const command = args[0]?.toLowerCase();

function printHelp() {
	console.log(`
🤖 Homelab Browser Bot CLI

사용법:
  bun run cli <command> [arguments]

명령어 목록:
  status                     Browserless 연결 상태, 쿠키 및 DB 스냅샷 요약 확인
  check <url | key>          특정 네이버 상품 또는 등록된 키 즉시 조회 (단발성 실행)
  sync                       로컬 크롬(CDP 9222)에서 네이버 로그인 쿠키 자동 추출 및 동기화
  screenshot <url> [파일명]  임의의 웹페이지 즉시 캡처 후 이미지 파일로 저장
  test:webhook [메시지]      Discord Webhook 정상 연동 여부 테스트 발송
  snapshots                  현재 DB에 저장된 모든 모니터링 스냅샷 목록 조회
  help                       도움말 출력

등록된 상품 키 목록:
${NAVER_PRODUCTS.map((p) => `  - ${p.key.padEnd(26)} (${p.name})`).join("\n")}

예시:
  bun run cli status
  bun run cli sync
  bun run cli check momos_fruity_bonbon_1kg
  bun run cli check https://brand.naver.com/momoscoffee/products/10032632384
  bun run cli screenshot https://news.ycombinator.com hn.png
`);
}

async function handleStatus() {
	console.log("\n========================================");
	console.log("📊 Homelab Browser Bot 시스템 상태");
	console.log("========================================\n");

	// 1. Browserless 상태 확인
	const browserlessUrl = process.env.BROWSERLESS_URL || "http://localhost:3000";
	process.stdout.write(`🌐 Browserless (${browserlessUrl}): `);
	try {
		const res = await fetch(`${browserlessUrl}/pressure`, {
			signal: AbortSignal.timeout(3000),
		});
		if (res.ok) {
			const p = ((await res.json()) as any)?.pressure || {};
			console.log(
				`✅ 정상 (CPU: ${p.cpu ?? 0}%, RAM: ${p.memory ?? 0}%, 세션: ${p.running ?? 0}/${p.maxConcurrent ?? 5})`,
			);
		} else {
			console.log(`⚠️ 응답 오류 (HTTP ${res.status})`);
		}
	} catch (err: any) {
		console.log(`❌ 연결 실패 (${err.message})`);
	}

	// 2. 네이버 쿠키 상태
	const cookies = getNaverCookies();
	const isExpired = getSetting("naver_session_expired") === "true";
	process.stdout.write("🍪 네이버 로그인 세션: ");
	if (cookies.length === 0) {
		console.log("⚠️ 미등록 (bun run cli sync 필요)");
	} else if (isExpired) {
		console.log("🚨 만료됨 (bun run cli sync 로 갱신 필요)");
	} else {
		const aut = cookies.find((c) => c.name === "NID_AUT")?.value || "";
		console.log(`✅ 등록됨 (NID_AUT: ${aut.slice(0, 10)}...)`);
	}

	// 3. Discord Webhook
	const webhook = process.env.DISCORD_WEBHOOK_URL;
	process.stdout.write("📢 Discord Webhook: ");
	console.log(
		webhook
			? `✅ 설정됨 (${webhook.slice(0, 35)}...)`
			: "⚠️ 미설정 (콘솔 출력 모드)",
	);

	// 4. DB 스냅샷 개수
	const snapshots = db
		.query("SELECT key, last_value, updated_at FROM site_snapshots")
		.all() as Array<{
		key: string;
		last_value: string;
		updated_at: string;
	}>;
	console.log(`💾 저장된 스냅샷 수: ${snapshots.length}개`);
	console.log(`📦 등록된 모니터링 상품 수: ${NAVER_PRODUCTS.length}개\n`);
}

async function handleCheck(target?: string) {
	if (!target) {
		console.error("❌ 조회할 URL 또는 등록된 키를 입력하세요.\n");
		for (const p of NAVER_PRODUCTS) {
			console.log(`   - ${p.key} (${p.name})`);
		}
		return;
	}

	// 키 매핑 확인
	const matchedProduct = NAVER_PRODUCTS.find((p) => p.key === target);
	const targetUrl = matchedProduct ? matchedProduct.url : target;
	const isNaverUrl = targetUrl.includes("naver.com");

	if (isNaverUrl) {
		const displayName = matchedProduct ? `[${matchedProduct.name}] ` : "";
		console.log(`\n🔍 네이버 상품 조회 중: ${displayName}${targetUrl}`);
		const start = performance.now();
		const result = await checkNaverProduct(
			targetUrl,
			matchedProduct?.key || "cli_check",
		);
		const elapsed = ((performance.now() - start) / 1000).toFixed(2);

		if (!result) {
			console.log("❌ 조회 실패 또는 쿠키 미설정");
			return;
		}

		console.log(`\n📦 상품명: ${result.title}`);
		console.log(
			`🔐 로그인 여부: ${result.isUserLoggedIn ? "✅ 로그인됨 (멤버십/쿠폰 적용)" : "❌ 비로그인 (게스트)"}`,
		);
		if (result.originalPrice) console.log(`🏷️  원가: ${result.originalPrice}`);
		if (result.discountedPrice)
			console.log(`💸 기본할인가: ${result.discountedPrice}`);
		console.log(
			`🔥 최종혜택가: ${result.finalMemberPrice} ${result.couponLabel ? `(${result.couponLabel})` : ""}`,
		);
		console.log(`⚡ 소요 시간: ${elapsed}초\n`);
	} else {
		console.log(`\n🔍 웹페이지 스크래핑 중: ${targetUrl}`);
		const data = await bot.getContent(targetUrl);
		console.log(`✅ 응답 크기: ${data.length}자\n`);
	}
}

async function handleScreenshot(url?: string, filename = "screenshot.png") {
	if (!url) {
		console.error(
			"❌ 캡처할 URL을 입력하세요. (예: bun run cli screenshot https://google.com my.png)",
		);
		return;
	}

	console.log(`\n📸 캡처 진행 중: ${url}`);
	const start = performance.now();
	const buffer = await bot.screenshot({
		url,
		gotoOptions: { waitUntil: "domcontentloaded" },
		options: { fullPage: false },
	});
	const elapsed = ((performance.now() - start) / 1000).toFixed(2);

	writeFileSync(filename, Buffer.from(buffer));
	console.log(
		`✅ 저장 완료: ${filename} (${(buffer.byteLength / 1024).toFixed(1)} KB, ${elapsed}초)\n`,
	);
}

async function handleTestWebhook(
	message = "🔔 [Homelab Bot] Discord Webhook 테스트 메시지입니다.",
) {
	console.log(`\n📢 Discord Webhook 테스트 전송 중...`);
	await sendWebhook(message);
	console.log("✅ 전송 요청 완료!\n");
}

async function handleSnapshots() {
	const rows = db
		.query(
			"SELECT key, last_value, updated_at FROM site_snapshots ORDER BY updated_at DESC",
		)
		.all() as Array<{
		key: string;
		last_value: string;
		updated_at: string;
	}>;

	console.log("\n========================================");
	console.log(`💾 저장된 스냅샷 목록 (${rows.length}개)`);
	console.log("========================================\n");

	if (rows.length === 0) {
		console.log("  (저장된 스냅샷이 없습니다.)\n");
		return;
	}

	rows.forEach((r, i) => {
		console.log(`[${i + 1}] 키: ${r.key}`);
		console.log(`    값: ${r.last_value}`);
		console.log(`    갱신시각: ${r.updated_at}\n`);
	});
}

async function main() {
	switch (command) {
		case "status":
			await handleStatus();
			break;
		case "sync":
			await syncCookiesFromChrome();
			break;
		case "check":
			await handleCheck(args[1]);
			break;
		case "screenshot":
			await handleScreenshot(args[1], args[2]);
			break;
		case "test:webhook":
		case "webhook":
			await handleTestWebhook(args[1]);
			break;
		case "snapshots":
		case "list":
			await handleSnapshots();
			break;
		case "help":
		case "--help":
		case "-h":
		case undefined:
			printHelp();
			break;
		default:
			console.log(`알 수 없는 명령어: "${command}"`);
			printHelp();
			break;
	}
}

main().catch((err) => {
	console.error("CLI 에러:", err.message);
	process.exit(1);
});
