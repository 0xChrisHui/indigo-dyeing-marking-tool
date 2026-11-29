import { storefrontContext } from "@/features/storefront/context";
import { LegalPage } from "@/features/storefront/legal";

export default async function Page({ params }: { params: Promise<{ region: string }> }) {
  const region = await storefrontContext((await params).region);
  return <LegalPage region={region} policy="privacy" />;
}
