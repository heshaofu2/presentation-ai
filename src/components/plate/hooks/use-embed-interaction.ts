import { useEffect, useRef, useState } from "react";

export function useEmbedInteraction(
  provider: string | undefined,
  url: string | undefined,
  readOnly: boolean,
) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const enabled =
    !readOnly &&
    !!url &&
    provider !== undefined &&
    provider !== "image" &&
    provider !== "infographic";

  useEffect(() => {
    if (!active) return;

    const exitOutside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !contentRef.current?.contains(event.target)
      ) {
        setActive(false);
      }
    };
    document.addEventListener("pointerdown", exitOutside, true);
    document.addEventListener("focusin", exitOutside, true);
    return () => {
      document.removeEventListener("pointerdown", exitOutside, true);
      document.removeEventListener("focusin", exitOutside, true);
    };
  }, [active]);

  return {
    contentRef,
    locked: enabled && !active,
    active: enabled && active,
    activate: () => setActive(true),
  };
}
