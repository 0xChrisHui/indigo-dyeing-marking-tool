"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main><h1>Unable to load this page</h1><Button onClick={reset}>Try again</Button></main>;
}
