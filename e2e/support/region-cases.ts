export const routingCases = [
  { name: "manual before relay and country", choice: "me", relay: "valid", country: "US", region: "me" },
  { name: "relay before country", relay: "valid", country: "US", region: "cn" },
  { name: "invalid relay defers to country", relay: "invalid", country: "US", region: "us" },
  { name: "invalid relay without country", relay: "invalid", region: "global" },
  { name: "China", country: "CN", region: "cn" },
  { name: "Hong Kong", country: "HK", region: "cn" },
  { name: "unknown country", country: "ZZ", region: "global" },
  { name: "no signals", region: "global" },
  { name: "bot with trusted relay", bot: true, relay: "valid", country: "CN", region: "global" },
  { name: "bot with invalid relay", bot: true, relay: "invalid", country: "CN", region: "global" },
  { name: "bot without relay", bot: true, country: "CN", region: "global" },
  { name: "manual choice for bot", choice: "me", bot: true, relay: "valid", country: "CN", region: "me" },
] as const satisfies readonly RoutingCase[];

export type RoutingCase = {
  name: string;
  choice?: string;
  relay?: "valid" | "invalid";
  country?: string;
  bot?: boolean;
  region: string;
};

export function routingHeaders(input: RoutingCase, relayValue?: string): Record<string, string> {
  return {
    ...(input.relay === "valid" && relayValue ? { "x-edge-secret": relayValue } : {}),
    ...(input.relay === "invalid" ? { "x-edge-secret": "invalid-" + (relayValue ?? "fixture") } : {}),
    ...(input.country ? { "x-vercel-ip-country": input.country } : {}),
    ...(input.choice ? { cookie: "indigo_region=" + input.choice } : {}),
    "user-agent": input.bot ? "Googlebot" : "Indigo Acceptance Browser",
  };
}
