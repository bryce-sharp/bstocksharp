import * as React from "react";
import AppShell from "@/components/shared/AppShell";

export default function MiscLayout({ children }: { children: React.ReactNode }) {
  return <AppShell current="misc">{children}</AppShell>;
}
