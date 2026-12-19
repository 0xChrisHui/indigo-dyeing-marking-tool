import { notFound } from "next/navigation";
import { DraftConsole } from "@/features/ig-drafts/draft-console";
import { listDrafts } from "@/features/ig-drafts/queue";
import { draftAdmin } from "@/features/ig-drafts/scope";

export default async function InstagramPage({ searchParams }: { searchParams: Promise<{ queued?: string | string[] }> }) {
  const scope = await draftAdmin();
  if (!scope) notFound();
  const [drafts, params] = await Promise.all([listDrafts(scope), searchParams]);
  return <DraftConsole drafts={drafts} queued={params.queued === "1"} />;
}
