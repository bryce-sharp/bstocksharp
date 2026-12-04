import * as React from "react";
import AppShell from "@/components/shared/AppShell";

export default function DevLayout({ children }: { children: React.ReactNode }) {
  return <AppShell current="dev">{children}</AppShell>;
}
