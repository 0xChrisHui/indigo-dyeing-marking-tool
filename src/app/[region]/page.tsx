import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { HeroFxSlot } from "@/features/foundation/slots";
import { contactChannels } from "@/features/storefront/contact-channels";
import { storefrontContext, storefrontTranslations } from "@/features/storefront/context";
import { SampleGallery } from "@/features/storefront/gallery";
import { LegalLinks } from "@/features/storefront/legal";
import { ConsultEntrySlot } from "@/features/storefront/slots";
import styles from "@/features/storefront/storefront.module.css";

export default async function RegionHome({ params }: { params: Promise<{ region: string }> }) {
  const context = await storefrontContext((await params).region);
  const t = await storefrontTranslations(context.locale);
  const channels = await contactChannels();
  return (
    <>
      <div className={styles.hero}>
        <Image src="/fixtures/storefront/indigo-hero-sample.png" className={styles.heroImage}
          width={1672} height={941} alt={t("heroAlt")} sizes="(max-width: 72rem) 100vw, 72rem" preload />
        <HeroFxSlot />
      </div>
      <p className="mt-2 mb-5 text-sm text-muted-foreground">{t("effect")}</p>
      <h1>{t("homeTitle")}</h1>
      <p className="max-w-prose">{t("homeDescription")}</p>
      <div className="mt-5 flex flex-wrap items-start gap-4">
        <Button asChild><Link href={`/${context.regionKey}/products`}>{t("browse")}</Link></Button>
        <ConsultEntrySlot whatsapp={channels.whatsapp} group />
      </div>
      <SampleGallery context={context} />
      <LegalLinks context={context} />
    </>
  );
}
