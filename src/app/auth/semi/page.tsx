import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { config } from "@/features/admin/adapters/auth-semi/flow";
import { cookie, localSession } from "@/features/admin/sessions";

export default async function SignIn() {
  if (!config() && !(await localSession((await cookies()).get(cookie)?.value))?.run_id) notFound();
  return <main className="mx-auto max-w-xl p-6">
    <h1 className="mb-5 text-2xl font-semibold">Administration</h1>
    <Link prefetch={false} className="inline-block rounded border px-4 py-2 underline" href="/auth/semi/start">Sign in with Semi</Link>
  </main>;
}
