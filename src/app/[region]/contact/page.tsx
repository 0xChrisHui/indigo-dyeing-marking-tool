import { z } from "zod";
import { Button } from "@/components/ui/button";
import { ContactForm } from "@/features/storefront/contact-form";
import { LegalLinks } from "@/features/storefront/links";
import { pageMetadata } from "@/features/storefront/page-metadata";
import { storefrontRegion } from "@/features/storefront/presentation";

function consultationNumber() {
  const number = process.env.STOREFRONT_WHATSAPP_NUMBER;
  return number && /^[1-9]\d{6,14}$/.test(number) ? number : undefined;
}

export async function generateMetadata({ params }: { params: Promise<{ region: string }> }) {
  return pageMetadata((await params).region, { title: "contact", description: "responseTime" });
}

export default async function ContactPage({ params }: { params: Promise<{ region: string }> }) {
  const { context: { regionKey }, attrs, t } = await storefrontRegion((await params).region);
  const domestic = regionKey === "cn";
  const email = domestic ? z.email().safeParse(process.env.STOREFRONT_CONTACT_EMAIL).data : undefined;
  const whatsapp = domestic ? undefined : consultationNumber();
  const hours = process.env.STOREFRONT_SERVICE_HOURS?.trim();
  const mailto = email ? "mailto:" + encodeURIComponent(email).replace("%40", "@") : undefined;
  return (
    <>
      <section {...attrs} className="grid max-w-2xl gap-4">
        <h1>{t("contact")}</h1>
        <p>{t("responseTime")}</p>
        <dl className="grid gap-1">
          <dt className="font-medium">{t("hours")}</dt>
          <dd>{hours ? <bdi>{hours}</bdi> : t("pending")}</dd>
        </dl>
        {domestic ? (
          <>
            {mailto
              ? <a dir="ltr" className="w-fit break-all underline" href={mailto}>{email}</a>
              : <p>{t("mailboxPending")}</p>}
            <ContactForm />
          </>
        ) : (
          <div className="card flex flex-wrap items-center gap-3 rounded-md">
            {whatsapp ? (
              <>
                <Button asChild><a href={`https://wa.me/${whatsapp}`}>{t("chat")}</a></Button>
                <Button asChild variant="outline"><a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(t("quote"))}`}>{t("quote")}</a></Button>
              </>
            ) : (
              <>
                <Button type="button" disabled>{t("chat")}</Button>
                <Button type="button" variant="outline" disabled>{t("quote")}</Button>
                <p>{t("pending")}</p>
              </>
            )}
          </div>
        )}
      </section>
      <LegalLinks region={regionKey} />
    </>
  );
}
