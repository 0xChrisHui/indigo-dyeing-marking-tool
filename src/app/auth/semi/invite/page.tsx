import type { Metadata } from "next";
import { AcceptInvitationForm } from "@/features/admin/components/accept-invitation";

export const metadata: Metadata = {
  title: "Semi invitation",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

export default function SemiInvitationPage() {
  return <main className="mx-auto max-w-xl space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Semi invitation</h1>
    <p>Sign in with your Semi account to accept this one-time invitation.</p>
    <AcceptInvitationForm />
  </main>;
}
