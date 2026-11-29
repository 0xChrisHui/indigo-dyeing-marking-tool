import Link from "next/link";
import { Button } from "@/components/ui/button";
import { FoundationHome } from "@/features/foundation/home";
import { storefrontContext } from "@/features/storefront/context";
import { storefrontCopy } from "@/features/storefront/copy";
import { PolicyLinks } from "@/features/storefront/legal";
import styles from "@/features/storefront/home.module.css";

export default async function RegionHome({ params }: { params: Promise<{ region: string }> }) {
  const context = await storefrontContext((await params).region);
  const copy = await storefrontCopy(context.locale);
  return (
    <div className="grid gap-8">
      <div className={styles.home}><FoundationHome /></div>
      <div>
        <Button asChild><Link href={`/${context.regionKey}/products`}>{copy.catalog}</Link></Button>
      </div>
      <PolicyLinks context={context} />
    </div>
  );
}
