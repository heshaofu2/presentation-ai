import { type PlateSlide } from "@/components/notebook/presentation/utils/parser";

export function isVisibleSlide(slide: PlateSlide) {
  return slide.hidden !== true;
}
