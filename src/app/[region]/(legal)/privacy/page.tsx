import { LegalPage, legalMetadata } from "@/features/storefront/legal-page";

export async function generateMetadata({ params }: { params: Promise<{ region: string }> }) {
  return legalMetadata((await params).region, "privacy");
}

export default async function Page({ params }: { params: Promise<{ region: string }> }) {
  return <LegalPage region={(await params).region} slug="privacy" />;
}
