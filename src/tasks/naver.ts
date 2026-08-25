// src/tasks/naver.ts
import { BrowserlessClient } from "../browserless";
import {
	DEFAULT_USER_AGENT,
	db,
	getNaverCookies,
	getSetting,
	log,
	sendWebhook,
	setSetting,
} from "../utils";

const bot = new BrowserlessClient();

export interface NaverPriceResult {
	title: string;
	isUserLoggedIn: boolean;
	originalPrice: string | null;
	discountedPrice: string | null;
	finalMemberPrice: string | null;
	couponLabel: string | null;
}

export async function checkNaverProduct(
	url: string,
	productKey: string,
): Promise<NaverPriceResult | null> {
	const cookies = getNaverCookies();

	if (cookies.length === 0) {
		return null;
	}

	const functionCode = `
export default async ({ page }) => {
  await page.setUserAgent('${DEFAULT_USER_AGENT}');
  await page.setExtraHTTPHeaders({
    'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
    'sec-ch-ua': '"Chromium";v="151", "Not;A=Brand";v="24", "Google Chrome";v="151"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"macOS"',
  });
  
  await page.setViewport({ width: 1440, height: 1000 });

  const cookiesToSet = ${JSON.stringify(cookies)};
  await page.setCookie(...cookiesToSet);

  await page.goto('${url}', { waitUntil: 'networkidle2', timeout: 25000 });
  await new Promise(resolve => setTimeout(resolve, 1500));

  const result = await page.evaluate(() => {
    const state = window.__PRELOADED_STATE__ || {};
    const bodyText = document.body.innerText;

    // 정확한 로그인 및 혜택가 판별:
    // 로그인된 사용자에게만 마이페이지/관심스토어/최대할인가/멤버십 혜택 문구가 노출됨
    const isUserLoggedIn =
      bodyText.includes('최대할인가') ||
      bodyText.includes('마이페이지') ||
      bodyText.includes('관심 스토어') ||
      bodyText.includes('1회 무료교환반품') ||
      bodyText.includes('최대 적립 포인트 1,987원') ||
      !!state.userNickname;

    const lines = bodyText.split('\\n').map(l => l.trim()).filter(Boolean);
    
    // 원가
    const originalPriceIdx = lines.findIndex(l => l.includes('할인 전 가격'));
    const originalPrice = originalPriceIdx !== -1 ? lines[originalPriceIdx + 1] : null;

    // 최대할인가
    const memberPriceIdx = lines.findIndex(l => l.includes('최대할인가'));
    const finalMemberPrice = memberPriceIdx > 0 ? lines[memberPriceIdx - 1] : null;

    // 기본 할인가
    const productPriceIdx = lines.findIndex(l => l === '상품 가격');
    const discountedPrice = productPriceIdx !== -1 ? lines[productPriceIdx + 1] : null;

    // 쿠폰 라벨
    const couponLabel = lines.find(l => l.includes('발급 완료') || l.includes('쿠폰')) || null;

    return {
      title: document.title,
      isUserLoggedIn,
      originalPrice,
      discountedPrice,
      finalMemberPrice: finalMemberPrice || discountedPrice,
      couponLabel
    };
  });

  return {
    data: result,
    type: 'application/json'
  };
};
`;

	try {
		const data = await bot.runFunction<NaverPriceResult>(functionCode, 20000);
		return data;
	} catch (err: any) {
		log("Naver", `❌ [${productKey}] 조회 실패: ${err.message}`);
		return null;
	}
}

export async function monitorNaverProduct(url: string, productKey: string) {
	log("Naver", `🔍 [${productKey}] 가격 및 로그인 상태 조회 중...`);
	const cookies = getNaverCookies();

	// 1. 쿠키가 아예 없는 경우
	if (cookies.length === 0) {
		const wasAlerted = getSetting("naver_no_cookies_alert") === "true";
		if (!wasAlerted) {
			setSetting("naver_no_cookies_alert", "true");
			await sendWebhook(
				`⚠️ **[네이버 쿠키 미설정 알림]**\n` +
					`네이버 로그인 쿠키가 등록되지 않아 맞춤 특가를 모니터링할 수 없습니다.\n\n` +
					`**💡 등록 방법:**\n` +
					`1. Mac 터미널에서 크롬 디버깅 모드 실행:\n` +
					`   \`/Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=9222 &\`\n` +
					`2. 쿠키 자동 동기화:\n` +
					`   \`bun run sync:cookies\``,
			);
		}
		log(
			"Naver",
			`⚠️ [${productKey}] 쿠키 미등록 상태입니다. 'bun run sync:cookies'를 실행하거나 .env에 입력하세요.`,
		);
		return;
	} else {
		setSetting("naver_no_cookies_alert", "false");
	}

	const result = await checkNaverProduct(url, productKey);
	if (!result) return;

	const {
		title,
		isUserLoggedIn,
		originalPrice,
		discountedPrice,
		finalMemberPrice,
		couponLabel,
	} = result;

	// 2. 세션 만료 검사
	const wasSessionExpired = getSetting("naver_session_expired") === "true";

	if (!isUserLoggedIn) {
		log(
			"Naver",
			`🚨 [${productKey}] 로그인 세션이 만료되었습니다. 'bun run sync:cookies'로 갱신해 주세요.`,
		);
		if (!wasSessionExpired) {
			setSetting("naver_session_expired", "true");
			await sendWebhook(
				`🚨 **[네이버 로그인 세션 만료 알림]**\n` +
					`인증 쿠키가 만료되어 맞춤 할인가(멤버십/쿠폰)를 조회할 수 없습니다.\n\n` +
					`**💡 세션 갱신 방법:**\n` +
					`1. Mac 터미널에서 크롬을 디버깅 모드로 실행:\n` +
					`   \`/Applications/Google\\ Chrome.app/Contents/MacOS/Google\\ Chrome --remote-debugging-port=9222 &\`\n` +
					`2. 쿠키 자동 동기화 실행:\n` +
					`   \`bun run sync:cookies\``,
			);
		}
		return;
	}

	// 3. 세션이 복구된 경우 복구 알림
	if (wasSessionExpired) {
		log(
			"Naver",
			`✅ [${productKey}] 네이버 로그인 세션이 정상 복구되었습니다!`,
		);
		setSetting("naver_session_expired", "false");
		await sendWebhook(
			`✅ **[네이버 세션 복구 완료]** 네이버 로그인이 정상 복구되어 모니터링을 재개합니다.`,
		);
	}

	// 4. 가격 변동 감지
	const currentPrice = finalMemberPrice || discountedPrice || "";
	if (!currentPrice) {
		log("Naver", `⚠️ [${productKey}] 가격 정보를 파싱하지 못했습니다.`);
		return;
	}

	const snapshotKey = `naver_price_${productKey}`;
	const row = db
		.query("SELECT last_value FROM site_snapshots WHERE key = ?")
		.get(snapshotKey) as { last_value: string } | null;

	if (!row) {
		db.run("INSERT INTO site_snapshots (key, last_value) VALUES (?, ?)", [
			snapshotKey,
			currentPrice,
		]);
		log(
			"Naver",
			`✨ [${productKey}] 최초 스냅샷 등록: ${currentPrice} (${couponLabel || "기본가"})`,
		);

		let initMsg = `✨ **[네이버 브랜드스토어 모니터링 등록 완료]**\n`;
		initMsg += `📦 **상품명**: ${title}\n`;
		if (originalPrice) initMsg += `🏷️ **원가 (정상가)**: ${originalPrice}\n`;
		if (discountedPrice) initMsg += `💸 **기본 할인가**: ${discountedPrice}\n`;
		initMsg += `🔥 **현재 혜택가**: **${currentPrice}** ${couponLabel ? `(${couponLabel})` : ""}\n`;
		initMsg += `⏰ **검사 주기**: 매일 오전 10:00, 오후 12:10, 오후 8:50\n`;
		initMsg += `🔗 [상품 페이지 바로가기](${url})`;

		let imageBuffer: ArrayBuffer | undefined;
		try {
			imageBuffer = await bot.screenshot({
				url,
				gotoOptions: { waitUntil: "domcontentloaded" },
			});
		} catch (_) {}

		await sendWebhook(initMsg, imageBuffer, "naver_init.png");
	} else if (row.last_value !== currentPrice) {
		log(
			"Naver",
			`🔔 [${productKey}] 가격 변동 감지! ${row.last_value} ➡️ ${currentPrice}`,
		);

		let message = `🔔 **[네이버 브랜드스토어 가격 변동 감지]**\n`;
		message += `📦 **상품명**: ${title}\n`;
		if (originalPrice) message += `🏷️ **원가 (정상가)**: ${originalPrice}\n`;
		if (discountedPrice) message += `💸 **기본 할인가**: ${discountedPrice}\n`;
		message += `🔥 **최종 혜택가**: **${currentPrice}** ${couponLabel ? `(${couponLabel})` : ""}\n`;
		message += `📊 **이전 가격**: ${row.last_value} ➡️ **현재 가격**: ${currentPrice}\n`;
		message += `🔗 [상품 페이지 바로가기](${url})`;

		let imageBuffer: ArrayBuffer | undefined;
		try {
			imageBuffer = await bot.screenshot({
				url,
				gotoOptions: { waitUntil: "domcontentloaded" },
			});
		} catch (_) {}

		await sendWebhook(message, imageBuffer, "naver_price.png");
		db.run(
			"UPDATE site_snapshots SET last_value = ?, updated_at = CURRENT_TIMESTAMP WHERE key = ?",
			[currentPrice, snapshotKey],
		);
	} else {
		log(
			"Naver",
			`🛒 [${productKey}] 로그인 확인 완료 | 현재가: ${currentPrice} ${couponLabel ? `(${couponLabel})` : ""} (변동 없음)`,
		);
	}
}
