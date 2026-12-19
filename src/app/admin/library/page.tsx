import { notFound } from "next/navigation";
import { libraryCopy } from "@/features/content-library/copy";
import { LibraryConsole } from "@/features/content-library/library-console";
import { listSamples } from "@/features/content-library/samples";
import { libraryAdmin } from "@/features/content-library/scope";

export default async function LibraryPage() {
  const scope = await libraryAdmin(undefined, true);
  if (!scope) notFound();
  if (process.env.TARGET_KIND === "test" && !scope.run) {
    return <><h1>Library</h1><p>Open a library test session to manage synthetic content.</p></>;
  }
  const [samples, { copy, terms }] = await Promise.all([listSamples(scope), libraryCopy(scope)]);
  return (
    <>
      <h1>Library</h1>
      <LibraryConsole copy={copy} terms={terms} samples={samples.map((sample) => ({
        id: sample.sample_id, title: sample.title, status: sample.status, source: sample.source,
        region: sample.region_key, createdAt: sample.created_at.toISOString().slice(0, 10),
        reviewer: sample.approved_by, approvedAt: sample.approved_at?.toISOString().slice(0, 10),
      }))} />
    </>
  );
}
