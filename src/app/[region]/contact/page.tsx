import { storefrontContext } from "@/features/storefront/context";
import { storefrontCopy } from "@/features/storefront/copy";
import { PolicyLinks } from "@/features/storefront/legal";

export default async function ContactPage({ params }: { params: Promise<{ region: string }> }) {
  const context = await storefrontContext((await params).region);
  const copy = await storefrontCopy(context.locale);
  return (
    <div className="grid gap-8">
      <div>
        <h1>{copy.contact}</h1>
        <h2 className="text-xl" id={context.regionKey === "cn" ? undefined : "group-quote"}>
          {context.regionKey === "cn" ? copy.email : copy.groupQuote}
        </h2>
        <p>{copy.unavailable}</p>
      </div>
      <PolicyLinks context={context} />
    </div>
  );
}
