"use client";

import * as React from "react";
import { cn, initials } from "@/lib/utils";

interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  name: string;
  src?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
}

const sizeMap = {
  xs: "h-7 w-7 text-[10px]",
  sm: "h-9 w-9 text-xs",
  md: "h-11 w-11 text-sm",
  lg: "h-16 w-16 text-lg",
  xl: "h-24 w-24 text-2xl",
  "2xl": "h-32 w-32 text-3xl",
};

/**
 * Member avatar with a soft gradient fallback derived from the name, so even
 * members without a photo look intentional and presentable in lists.
 */
export function Avatar({ name, src, size = "md", className, ...props }: AvatarProps) {
  const [errored, setErrored] = React.useState(false);
  const showFallback = !src || errored;
  // Stable hue per-name for the fallback gradient.
  const hue = React.useMemo(() => {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    return h;
  }, [name]);

  return (
    <div
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full",
        sizeMap[size],
        className,
      )}
      {...props}
    >
      {showFallback ? (
        <div
          className="flex h-full w-full items-center justify-center font-semibold text-white"
          style={{
            background: `linear-gradient(135deg, hsl(${hue} 65% 58%), hsl(${(hue + 40) % 360} 65% 48%))`,
          }}
        >
          {initials(name)}
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          className="h-full w-full object-cover"
          onError={() => setErrored(true)}
          loading="lazy"
        />
      )}
    </div>
  );
}
