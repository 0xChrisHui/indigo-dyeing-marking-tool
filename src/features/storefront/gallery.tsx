import Image from "next/image";
import { readApprovedSamples } from "@/features/content-library/read";
import { sampleDesign, type RegionContext } from "@/lib/contracts";
import { storefrontTranslations } from "./context";
import styles from "./storefront.module.css";

export async function SampleGallery({ context }: { context: RegionContext }) {
  const t = await storefrontTranslations(context.locale);
  const samples = (await readApprovedSamples(context.regionKey)).flatMap((sample) => {
    const parsed = sampleDesign.safeParse(sample);
    return parsed.success && parsed.data.status === "approved" &&
      parsed.data.regionKeys.includes(context.regionKey) ? [parsed.data] : [];
  });
  if (!samples.length) return null;
  return (
    <section className="mt-12" aria-label={t("samples")}>
      <h2 className="mb-4 text-2xl">{t("samples")}</h2>
      <p className="mb-4">{t("effectNote")}</p>
      <ul className={styles.sampleGrid}>
        {samples.map((sample) => (
          <li key={sample.sampleId}>
            <Image className={styles.sampleImage} src={sample.imageRoute} alt={sample.title} width={640} height={480}
              sizes="(max-width: 40rem) 100vw, 22rem" unoptimized />
            <p className="mt-2">{t("effect")}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
