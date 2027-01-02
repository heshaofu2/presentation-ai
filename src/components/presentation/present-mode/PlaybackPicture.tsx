"use client";

import { cloneElement, useContext, type ReactElement } from "react";
import { ReadingLayout } from "./reading-layout";

// Let the browser pick a source before downloading the original, including
// during hydration. Retain the owner or share query for the same access checks.
export function PlaybackPicture({
  src,
  children,
}: {
  src?: string;
  children: ReactElement<{ loading?: "lazy" | "eager" }>;
}) {
  const { playback } = useContext(ReadingLayout);
  if (!playback || !src?.startsWith("/api/slides/images/")) return children;
  return (
    <picture className="contents">
      <source
        media="(max-width: 767px), (pointer: coarse) and (max-width: 1000px)"
        srcSet={src + (src.includes("?") ? "&" : "?") + "size=mobile"}
      />
      {/* Avoid an eager fallback request before WebKit attaches the source. */}
      {cloneElement(children, { loading: "lazy" })}
    </picture>
  );
}
