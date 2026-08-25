// src/browserless.ts
const BASE_URL = process.env.BROWSERLESS_URL || "http://localhost:3000";
const TOKEN = process.env.BROWSERLESS_TOKEN;

export interface ScrapePayload {
  url: string;
  elements: Array<{ selector: string }>;
}

export interface ScrapeResult {
  data?: Array<{
    selector?: string;
    results?: Array<{
      text?: string;
      html?: string;
      attributes?: Array<{ name: string; value: string }>;
    }>;
  }>;
  [key: string]: any;
}

interface ScreenshotOptions {
  url: string;
  options?: {
    fullPage?: boolean;
    type?: "png" | "jpeg";
  };
  gotoOptions?: {
    waitUntil?: "load" | "domcontentloaded" | "networkidle0" | "networkidle2";
  };
}

export class BrowserlessClient {
  private getUrl(endpoint: string): string {
    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    return TOKEN ? `${BASE_URL}${cleanEndpoint}?token=${TOKEN}` : `${BASE_URL}${cleanEndpoint}`;
  }

  // 1. 단순 렌더링된 HTML/텍스트 수집
  async getContent(url: string, timeoutMs = 30000): Promise<string> {
    const res = await fetch(this.getUrl("/content"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`[Content Failed] ${res.statusText}`);
    return await res.text();
  }

  // 2. DOM 선택자 기반 데이터 스크래핑
  async scrape(payload: ScrapePayload, timeoutMs = 30000): Promise<ScrapeResult> {
    const res = await fetch(this.getUrl("/scrape"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`[Scrape Failed] ${res.statusText}`);
    return (await res.json()) as ScrapeResult;
  }

  // 3. Grafana / 대시보드 스크린샷 캡처 (바이너리 버퍼 반환)
  async screenshot(options: ScreenshotOptions, timeoutMs = 30000): Promise<ArrayBuffer> {
    const res = await fetch(this.getUrl("/screenshot"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`[Screenshot Failed] ${res.statusText}`);
    return await res.arrayBuffer();
  }

  // 4. 고도화된 SPA 스크립트 실행 (/function)
  async runFunction<T = any>(functionCode: string, timeoutMs = 45000): Promise<T> {
    const res = await fetch(this.getUrl("/function"), {
      method: "POST",
      headers: { "Content-Type": "application/javascript" },
      body: functionCode,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`[Function Failed ${res.status}] ${errText}`);
    }
    const json = (await res.json()) as any;
    return json.data as T;
  }
}
