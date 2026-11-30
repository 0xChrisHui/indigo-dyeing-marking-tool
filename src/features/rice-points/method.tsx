"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function RiceOption({ orderId }: { orderId?: string }) {
  const t = useTranslations("rice-points");
  const panel = useId();
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  return <div className="grid justify-items-start gap-3">
    <Button type="button" variant="outline" aria-expanded={open} aria-controls={panel}
      onClick={() => setOpen((value) => !value)}>{t("option")}</Button>
    <div id={panel} hidden={!open}>
      {orderId ? <form action="/api/rice/intents" method="post" className="grid justify-items-start gap-3">
        <input type="hidden" name="orderId" value={orderId} />
        <p>{t("testOrder")}</p>
        <p>{t("returnHint")}</p>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="refundAcknowledged" value="true" checked={confirmed} required
            onChange={(event) => setConfirmed(event.target.checked)} />
          {t("refund")}
        </label>
        <Button type="submit" disabled={!confirmed}>{t("pay")}</Button>
      </form> : <p>{t("selectOrder")}</p>}
    </div>
  </div>;
}
