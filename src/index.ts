// src/index.ts
import { NAVER_PRODUCTS } from "./config";
import { monitorNaverProduct } from "./tasks/naver";
import { log } from "./utils";

// 전체 등록된 네이버 상품 순차 모니터링
export async function runAllNaverMonitors() {
	log(
		"Scheduler",
		`🚀 등록된 네이버 상품 (${NAVER_PRODUCTS.length}개) 모니터링 시작...`,
	);
	for (const product of NAVER_PRODUCTS) {
		try {
			await monitorNaverProduct(product.url, product.key);
			// 브라우저리스 부하 방지를 위해 요청 간 2초 대기
			await new Promise((resolve) => setTimeout(resolve, 2000));
		} catch (err: any) {
			log(
				"Scheduler",
				`❌ [${product.name}] 모니터링 오류 발생: ${err.message}`,
			);
		}
	}
	log("Scheduler", "✅ 모든 상품 모니터링 완료.");
}

// Cron 스케줄러 등록 (매일 3회: 오전 10:00, 오후 12:10, 오후 8:50)
Bun.cron("0 10 * * *", runAllNaverMonitors); // 오전 10:00
Bun.cron("10 12 * * *", runAllNaverMonitors); // 오후 12:10
Bun.cron("50 20 * * *", runAllNaverMonitors); // 오후 8:50 (20:50)

log(
	"System",
	`🚀 Homelab Browser Bot 스케줄러가 시작되었습니다. (등록된 상품: ${NAVER_PRODUCTS.length}개)`,
);

// 봇 시작 시 즉시 1회 실행
(async () => {
	await runAllNaverMonitors();
})();
