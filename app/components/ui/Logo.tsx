"use client";

import { forwardRef } from "react";
import { cn } from "@/app/lib/utils";

interface LogoProps extends React.HTMLAttributes<HTMLImageElement> {
  variant?: "default" | "light" | "dark";
  size?: "sm" | "md" | "lg" | "xl";
  showText?: boolean;
}

const sizeClasses = {
  sm: "h-6 w-auto",
  md: "h-8 w-auto",
  lg: "h-10 w-auto",
  xl: "h-12 w-auto",
};

export const Logo = forwardRef<HTMLImageElement, LogoProps>(
  ({ className, variant = "default", size = "md", showText = false, ...props }, ref) => {
    const src = variant === "light" ? "/logo-light.png" : "/mainlogo.png";

    return (
      <span
        className={cn(
          "inline-flex items-center gap-2",
          variant === "default" && "dark:rounded-md dark:bg-white dark:px-1 dark:py-0.5",
          className,
        )}
      >
        <img
          ref={ref}
          src={src}
          alt="SocietyAI"
          decoding="async"
          className={cn(sizeClasses[size], "transition-opacity duration-200", variant === "light" && "invert")}
          {...props}
        />
        {showText && (
          <span className="font-sans font-semibold tracking-tight text-foreground">
            Society<span className="text-primary">AI</span>
          </span>
        )}
      </span>
    );
  }
);

Logo.displayName = "Logo";

export function LogoMark({ className, size = "md", variant = "default", ...props }: LogoProps) {
  const sizeClasses = {
    sm: "h-6 w-auto",
    md: "h-8 w-auto",
    lg: "h-10 w-auto",
    xl: "h-12 w-auto",
  };
  const src = variant === "light" ? "/logo-light.png" : "/mainlogo.png";

  return (
    <img
      src={src}
      alt="SocietyAI"
      className={cn(sizeClasses[size], className)}
      {...props}
    />
  );
}
