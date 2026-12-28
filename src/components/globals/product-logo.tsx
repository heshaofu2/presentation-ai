import { productName } from "@/config/brand";
import Image from "next/image";

export default function ProductLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 align-middle text-lg font-semibold tracking-wide">
      <Image
        src="/icon.svg"
        alt={compact ? productName : ""}
        width={28}
        height={28}
        unoptimized
      />
      {!compact && <span>{productName}</span>}
    </span>
  );
}
