"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Surface — the rounded "card" container used across the app.
 * A thin wrapper so we can tweak the card look in one place.
 */
const Surface = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        "rounded-xl border border-border bg-card text-card-foreground shadow-sm",
        className,
      )}
      {...props}
    />
  ),
);
Surface.displayName = "Surface";

const SurfaceHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("flex items-center justify-between gap-3 px-5 pt-5", className)} {...props} />
  ),
);
SurfaceHeader.displayName = "SurfaceHeader";

const SurfaceTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, ...props }, ref) => (
    <h3 ref={ref} className={cn("text-base font-semibold tracking-tight", className)} {...props} />
  ),
);
SurfaceTitle.displayName = "SurfaceTitle";

const SurfaceContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, ...props }, ref) => (
    <div ref={ref} className={cn("px-5 pb-5 pt-4", className)} {...props} />
  ),
);
SurfaceContent.displayName = "SurfaceContent";

export { Surface, SurfaceHeader, SurfaceTitle, SurfaceContent };
