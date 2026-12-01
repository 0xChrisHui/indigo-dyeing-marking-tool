import zh from "./messages/zh.json";

export function statusPage(state: "pending" | "succeeded" | "expired" | "canceled" | "refund" | "error", status: number, orderId?: string) {
  const message = {
    pending: zh.pending, succeeded: zh.testOrder, expired: zh.expired, canceled: zh.canceled, refund: zh.manualRefund, error: zh.error,
  }[state];
  const heading = state === "succeeded" ? zh.paid : zh.title;
  const link = orderId ? "/cn/pay?orderId=" + encodeURIComponent(orderId) : "/cn/orders/lookup";
  const html = `<!doctype html><html lang="zh-Hans"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${heading}</title></head>
<body><main><h1>${heading}</h1><p>${message}</p>${state === "pending" ? "<p>" + zh.returnHint + "</p>" : ""}
<p><a href="${link}">${orderId ? zh.retry : zh.orderLookup}</a></p></main></body></html>`;
  return new Response(html, { status, headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  } });
}
