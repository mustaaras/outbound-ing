import { useId } from "react";
import { cn } from "@/lib/utils";

export function BrandLogo({
  className,
  size = "md",
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `ob-grad-${uid}`;
  const maskId = `ob-mask-${uid}`;

  const iconSize =
    size === "sm" ? "h-7 w-7" : size === "lg" ? "h-10 w-10" : "h-8 w-8";
  const textSize =
    size === "sm" ? "text-base" : size === "lg" ? "text-2xl" : "text-lg";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-semibold tracking-tight",
        className
      )}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 512 512"
        className={cn("shrink-0", iconSize)}
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id={gradId}
            x1="332"
            y1="84"
            x2="434"
            y2="186"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="55%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#0d9488" />
          </linearGradient>
          <mask
            id={maskId}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="512"
            height="512"
          >
            <rect width="512" height="512" fill="white" />
            <line
              x1="240"
              y1="278"
              x2="460"
              y2="58"
              stroke="black"
              strokeWidth="99"
              strokeLinecap="butt"
            />
          </mask>
        </defs>
        <circle
          cx="240"
          cy="278"
          r="124"
          className="stroke-zinc-950 dark:stroke-zinc-100"
          strokeWidth="66"
          mask={`url(#${maskId})`}
        />
        <path
          d="M 332 84 H 434 V 186 A 157 157 0 0 0 332 84 Z"
          fill={`url(#${gradId})`}
        />
      </svg>
      <span className={textSize}>
        outbound<span className="text-emerald-500">.ing</span>
      </span>
    </span>
  );
}
