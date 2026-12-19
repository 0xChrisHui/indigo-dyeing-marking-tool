"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";

export function PaymentReturnLink({ href }: { href: string }) {
  const payments = useTranslations("payments");
  const checkout = useTranslations("checkout");
  useEffect(() => { window.location.replace(href); }, [href]);
  return <section className="grid max-w-xl gap-4">
    <h1>{payments("heading")}</h1>
    <a className="underline" href={href}>{checkout("orders")}</a>
  </section>;
}
