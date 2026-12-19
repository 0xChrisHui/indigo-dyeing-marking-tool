import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { currentSession, orderForPayment } from "@/features/checkout";
import { available } from "@/features/checkout/session";
import { authorizeFixture } from "@/lib/acceptance/authorize";
import { activeCashierRun } from "@/features/rice-points/acceptance";
import { moduleId, providerId } from "@/features/rice-points/model";
import { intentByProvider } from "@/features/rice-points/store";
import zh from "@/features/rice-points/messages/zh.json";

export const metadata = { title: zh.title, referrer: "no-referrer" as const };

export default async function MockCashier({ params }: { params: Promise<{ id: string }> }) {
  const id = providerId.safeParse((await params).id).data;
  const request = new Request("http://localhost", { headers: await headers() });
  if (!id || !available() || !authorizeFixture(request, moduleId)) notFound();
  const intent = await intentByProvider(id);
  if (intent?.mode !== "mock" || !await orderForPayment(intent.order_id, await currentSession()) ||
      !await activeCashierRun(intent.order_id)) notFound();
  return <section lang="zh-Hans" className="grid gap-4">
    <h1>{zh.title}</h1>
    <p>{zh.created}</p>
    <p>{zh.returnHint}</p>
    <Link className="w-fit underline" href={"/rice/return?rice_order_id=" + encodeURIComponent(id)} prefetch={false}>{zh.returnLink}</Link>
  </section>;
}
