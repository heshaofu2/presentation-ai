import { productName } from "@/config/brand";
import { cn } from "@/lib/utils";
import LocalFont from "next/font/local";
import type React from "react";
const AmericanTypewritter = LocalFont({
  src: "../../fonts/American_Typewriter.woff",
});

export default function ProductLogo(
  props: React.ButtonHTMLAttributes<HTMLDivElement> & { className?: string },
) {
  return (
    <div className={cn("h-7 w-24", props.className)} {...props}>
      <svg viewBox="0 0 70 15" className="h-full w-full">
        <text
          x="0"
          y="12"
          className={cn(
            "fill-current tracking-wide",
            AmericanTypewritter.className,
          )}
          fontSize="13"
          fontWeight="600"
        >
          {productName}
        </text>
      </svg>
    </div>
  );
}
