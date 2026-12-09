"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/app/lib/utils";

type BackButtonProps = {
  href?: string;
  label?: string;
  className?: string;
};

const classes = "inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-border/70 bg-card text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground";

export default function BackButton({ href, label = "Go back", className }: BackButtonProps) {
  const content = <ArrowLeft className="h-4 w-4" aria-hidden="true" />;

  if (href) {
    return <Link href={href} className={cn(classes, className)} aria-label={label} title={label}>{content}</Link>;
  }

  return <BackButtonAction label={label} className={className}>{content}</BackButtonAction>;
}

function BackButtonAction({ label, className, children }: BackButtonProps & { children: ReactNode }) {
  const router = useRouter();
  return <button type="button" onClick={() => router.back()} className={cn(classes, className)} aria-label={label} title={label}>{children}</button>;
}
