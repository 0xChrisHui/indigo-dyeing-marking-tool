import { LegalPage } from "@/features/storefront/legal-page";

export default async function Page({ params }: { params: Promise<{ region: string }> }) {
  return <LegalPage region={(await params).region} slug="privacy" />;
}
