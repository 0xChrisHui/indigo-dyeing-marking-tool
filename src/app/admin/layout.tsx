import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { adminIdentity } from "@/lib/access";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  if (!await adminIdentity()) notFound();
  return <main>{children}</main>;
}
