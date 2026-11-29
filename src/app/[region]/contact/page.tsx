import { ContactForm } from "@/features/storefront/contact-form";
import { contactChannels } from "@/features/storefront/contact-channels";
import { storefrontContext, storefrontTranslations } from "@/features/storefront/context";
import { LegalLinks } from "@/features/storefront/legal";
import { ConsultEntrySlot } from "@/features/storefront/slots";

export default async function ContactPage({ params }: { params: Promise<{ region: string }> }) {
  const context = await storefrontContext((await params).region);
  const t = await storefrontTranslations(context.locale);
  const channels = await contactChannels();
  return (
    <>
      <h1>{t("contact")}</h1>
      {context.regionKey === "cn" ? (
        <>
          <p className="mb-6">
            {channels.email ? <a className="underline" href={`mailto:${channels.email}`}><bdi dir="ltr">{channels.email}</bdi></a> : t("emailPending")}
          </p>
          <ContactForm enabled={Boolean(process.env.DATABASE_URL && process.env.JOBS_SHARED_SECRET)} />
        </>
      ) : (
        <>
          <p className="mb-2">{t("contactResponse")}</p>
          <p>{channels.hours ? t("serviceHours", { hours: channels.hours }) : t("serviceHoursPending")}</p>
          <div className="mt-6 flex flex-wrap gap-4">
            <ConsultEntrySlot whatsapp={channels.whatsapp} />
            <ConsultEntrySlot whatsapp={channels.whatsapp} group />
          </div>
        </>
      )}
      <LegalLinks context={context} />
    </>
  );
}
