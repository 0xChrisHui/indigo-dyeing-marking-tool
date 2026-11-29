import Link from "next/link";
import type { RegionContext } from "@/lib/contracts";
import { storefrontCopy } from "./copy";

const policies = ["terms", "privacy", "returns", "report"] as const;
type Policy = (typeof policies)[number];

export async function PolicyLinks({ context }: { context: RegionContext }) {
  const { legal } = await storefrontCopy(context.locale);
  return (
    <nav aria-label={legal.label} className="border-bs border-border pbs-5">
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {policies.map((policy) => (
          <li key={policy}>
            <Link className="underline" href={`/${context.regionKey}/${policy}`}>{legal[policy]}</Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export async function LegalPage({ region, policy }: { region: RegionContext; policy: Policy }) {
  const { legal, contact } = await storefrontCopy(region.locale);
  return (
    <div className="grid gap-5">
      <div>
        <h1>{legal[policy]}</h1>
        <h2 className="text-xl">{legal.pending}</h2>
      </div>
      {policy === "report" && <Link className="underline" href={`/${region.regionKey}/contact`}>{contact}</Link>}
      <PolicyLinks context={region} />
    </div>
  );
}
