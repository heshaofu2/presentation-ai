"use client";

import { useTranslations } from "next-intl";
import { Globe2 as GlobeIcon, Monitor, Smartphone } from "lucide-react";
import { useMemo } from "react";
import { VscLayers } from "react-icons/vsc";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useCommonValues } from "../hooks/useCommonValues";
import { useUpdateAllSlides } from "../hooks/useUpdateAllSlides";

export function FormatsSection() {
  const t = useTranslations("editor");
  const { currentFormatCategory, currentAspectRatio } = useCommonValues();
  const updateAllSlides = useUpdateAllSlides();

  // aspect options per top-level format
  const aspectOptions = useMemo(() => {
    if (currentFormatCategory === "presentation") {
      return [
        { value: "fluid", label: t("default"), sub: t("fluid"), icon: "monitor" },
        { value: "16:9", label: t("traditional"), sub: "16:9", icon: "monitor" },
        { value: "tall", label: t("tall"), sub: "85vh", icon: "smartphone" },
      ];
    }
    if (currentFormatCategory === "webpage") {
      return [
        {
          value: "fluid",
          label: t("fluid"),
          sub: t("responsiveWidth"),
          icon: "globe",
        },
        {
          value: "16:9",
          label: t("n169WideSection"),
          sub: "16:9",
          icon: "monitor",
        },
        { value: "A4", label: "A4", sub: "210×297mm", icon: "monitor" },
      ];
    }
    if (currentFormatCategory === "social") {
      return [
        { value: "1:1", label: t("square"), sub: "1:1", icon: "monitor" },
        { value: "4:5", label: t("portrait"), sub: "4:5", icon: "smartphone" },
        { value: "9:16", label: t("story"), sub: "9:16", icon: "smartphone" },
      ];
    }
    // document
    return [
      { value: "A4", label: "A4", sub: "210×297mm", icon: "monitor" },
      { value: "Letter", label: t("letter"), sub: "8.5×11in", icon: "monitor" },
    ];
  }, [currentFormatCategory]);

  const currentAspectValue = useMemo(() => {
    // Figure out the actual aspect value based on currentAspectRatio
    if (!currentAspectRatio) {
      // Defaults: presentation/fluid, social/1:1, document/A4, webpage/fluid
      if (
        currentFormatCategory === "presentation" ||
        currentFormatCategory === "webpage"
      )
        return "fluid";
      if (currentFormatCategory === "social") return "1:1";
      return "A4";
    }
    if (currentAspectRatio.type === "fluid") return "fluid";
    if (currentAspectRatio.type === "tall") return "tall";
    if (currentAspectRatio.type === "preset")
      return currentAspectRatio.value ?? "A4";
    if (currentAspectRatio.type === "ratio")
      return currentAspectRatio.value ?? "16:9";
    return "fluid";
  }, [currentAspectRatio, currentFormatCategory]);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <VscLayers className="h-4 w-4 text-muted-foreground" />
          {t("format")}
        </label>
        <Select
          value={currentFormatCategory}
          onValueChange={(val) => {
            // Types now allow for 'webpage'
            const category = val as
              | "presentation"
              | "social"
              | "document"
              | "webpage";
            // Enforce aspect ratio defaults for each category
            if (category === "presentation") {
              updateAllSlides({
                formatCategory: category,
                aspectRatio: { type: "fluid" },
              });
            } else if (category === "webpage") {
              updateAllSlides({
                formatCategory: category,
                aspectRatio: { type: "fluid" },
              });
            } else if (category === "social") {
              updateAllSlides({
                formatCategory: category,
                aspectRatio: { type: "ratio", value: "1:1" },
              });
            } else {
              // document
              updateAllSlides({
                formatCategory: category,
                aspectRatio: { type: "preset", value: "A4" },
              });
            }
          }}
        >
          <SelectTrigger className="rounded-full">
            <SelectValue placeholder={t("chooseFormat")} />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectLabel>{t("format")}</SelectLabel>
              <SelectItem value="presentation">{t("presentation")}</SelectItem>
              {/* <SelectItem value="webpage">Webpage</SelectItem> */}
              <SelectItem value="document">{t("document")}</SelectItem>
              <SelectItem value="social">{t("social")}</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {aspectOptions.map((o) => {
            const active = currentAspectValue === o.value;
            let Icon;
            if (o.icon === "globe") {
              Icon = GlobeIcon;
            } else if (o.icon === "smartphone") {
              Icon = Smartphone;
            } else {
              Icon = Monitor;
            }

            const onSelect = () => {
              // "fluid" and "tall" aspect ratio
              if (o.value === "fluid") {
                updateAllSlides({ aspectRatio: { type: "fluid" } });
              } else if (o.value === "tall") {
                updateAllSlides({ aspectRatio: { type: "tall" } });
              } else if (o.value === "A4" || o.value === "Letter") {
                updateAllSlides({
                  aspectRatio: { type: "preset", value: o.value },
                });
              } else {
                updateAllSlides({
                  aspectRatio: { type: "ratio", value: o.value },
                });
              }
            };
            return (
              <button
                key={o.value}
                type="button"
                onClick={onSelect}
                className={cn(
                  "w-full rounded-xl border p-4 text-left transition-colors",
                  active
                    ? "border-primary bg-muted/30 ring ring-primary"
                    : "border-border hover:bg-muted/20",
                )}
              >
                <div className="flex h-full flex-col items-start gap-2">
                  <Icon
                    className={cn(
                      "h-5 w-5",
                      active ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                  <div className="text-base font-semibold">{o.label}</div>
                  <div className="text-sm text-muted-foreground">{o.sub}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
