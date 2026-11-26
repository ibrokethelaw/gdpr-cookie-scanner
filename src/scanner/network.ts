import type { Page, Request, Response } from "playwright";
import type { NetworkRequest } from "../types.js";
import { classifyNetworkRequest } from "../classifiers/network-classifier.js";

export type NetworkPhase = "before-interaction" | "after-accept" | "after-reject";

export function createNetworkInterceptor(page: Page, phase: NetworkPhase, strict = false, targetUrl?: string) {
  const captured: NetworkRequest[] = [];
  const requestMap = new Map<Request, NetworkRequest>();

  const onResponse = (response: Response) => {
    const item = requestMap.get(response.request());
    if (item) {
      item.responseStatus = response.status();
      item.contentType = response.headers()["content-type"] ?? null;
    }
  };

  const onRequest = (request: Request) => {
    const url = request.url();

    // Skip data URIs and internal chrome requests
    if (url.startsWith("data:") || url.startsWith("chrome-extension:")) return;

    const pageUrl = request.isNavigationRequest() && request.frame() === page.mainFrame()
      ? url
      : page.url().startsWith("http") ? page.url() : targetUrl;
    const classification = classifyNetworkRequest(url, request.resourceType(), strict, pageUrl);

    const item: NetworkRequest = {
      url,
      method: request.method(),
      resourceType: request.resourceType(),
      initiator: null,
      isThirdParty: classification.isThirdParty,
      trackerCategory: classification.trackerCategory,
      trackerName: classification.trackerName,
      requiresConsent: classification.requiresConsent,
      capturedAt: phase,
      responseStatus: null,
      contentType: null,
    };
    captured.push(item);
    requestMap.set(request, item);
  };

  page.on("response", onResponse);
  page.on("request", onRequest);

  return {
    stop: () => {
      page.off("response", onResponse);
      page.off("request", onRequest);
    },
    getRequests: () => [...captured],
  };
}
