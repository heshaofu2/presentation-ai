import { createContext, useContext } from "react";

import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";
import { isFluidPresentation } from "@/lib/presentation/aspect-ratio";

export const ReflowContext = createContext(false);
export const ReadingLayout = createContext({
  narrow: false,
  continuous: false,
  playback: false,
});

export function useReadingLayout(slide?: PlateSlide) {
  const { narrow, continuous } = useContext(ReadingLayout);
  const fluid = isFluidPresentation(slide?.formatCategory, slide?.aspectRatio);
  const reflow =
    narrow &&
    (slide?.formatCategory ?? "presentation") === "presentation" &&
    !slide?.isImageSlide &&
    (fluid || slide?.aspectRatio?.value === "16:9");

  return { reflow, continuous, naturalHeight: continuous && (reflow || fluid) };
}
