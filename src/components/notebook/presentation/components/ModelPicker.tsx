"use client";

import { useTranslations } from "next-intl";
import { createLogger } from "@/lib/observability/logger";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@/components/ui/select";
import {
  fallbackModels,
  getSelectedModel,
  setSelectedModel,
  useLocalModels,
} from "@/hooks/presentation/useLocalModels";
import { usePresentationState } from "@/states/presentation-state";
import { Bot, Cpu, Loader2, Monitor } from "lucide-react";
import { useEffect, useRef } from "react";

const modelPickerLogger = createLogger("client:model-picker");
const OPENAI_MODELS = [
  {
    id: "gpt-4o-mini",
    label: "GPT-4o-mini",
    description: "Fast cloud model for everyday presentation drafts",
  },
  {
    id: "gpt-4o",
    label: "GPT-4o",
    description: "Balanced cloud model for higher quality drafts",
  },
  {
    id: "gpt-4.1-mini",
    label: "GPT-4.1-mini",
    description: "Efficient cloud model for structured generation",
  },
  {
    id: "gpt-4.1-nano",
    label: "GPT-4.1-nano",
    description: "Fastest, lowest-cost GPT-4.1 model",
  },
  {
    id: "gpt-4.1",
    label: "GPT-4.1",
    description: "Stronger cloud model for complex presentations",
  },
  {
    id: "gpt-5.2",
    label: "GPT-5.2",
    description: "Latest flagship GPT model",
  },
  {
    id: "gpt-5.2-chat-latest",
    label: "GPT-5.2 Chat",
    description: "Latest ChatGPT-style GPT-5.2 model",
  },
  {
    id: "gpt-5.2-pro",
    label: "GPT-5.2 Pro",
    description: "More compute for harder problems",
  },
  {
    id: "gpt-5.1",
    label: "GPT-5.1",
    description: "Flagship GPT model with configurable reasoning",
  },
  {
    id: "gpt-5",
    label: "GPT-5",
    description: "Previous GPT-5 reasoning model",
  },
  {
    id: "gpt-5-mini",
    label: "GPT-5-mini",
    description: "Faster, cost-efficient GPT-5 model",
  },
  {
    id: "gpt-5-nano",
    label: "GPT-5-nano",
    description: "Fastest, most cost-efficient GPT-5 model",
  },
] as const;

const ARK_CLOUD_MODELS = [
  {
    id: "ark-deepseek",
    label: "DeepSeek",
    description: "Volcengine Ark",
  },
] as const;

export type CloudModelOptions = {
  cloudProvider: "ark" | "openai" | "aliyun";
  aliyunModel?: string;
};

export function ModelPicker({
  shouldShowLabel = true,
  cloudProvider,
  aliyunModel,
}: CloudModelOptions & { shouldShowLabel?: boolean }) {
  const t = useTranslations("editor");
  const { modelProvider, setModelProvider, modelId, setModelId } =
    usePresentationState();

  const { data: modelsData, isLoading, isInitialLoad } = useLocalModels();
  const hasRestoredFromStorage = useRef(false);
  const cloudModels = cloudProvider === "ark" ? ARK_CLOUD_MODELS : OPENAI_MODELS;
  const cloudOptions = [
    ...(aliyunModel
      ? [{ value: "aliyun", label: aliyunModel, description: t("aliyunModelStudio") }]
      : []),
    ...(cloudProvider === "aliyun"
      ? []
      : cloudModels.map((model) => ({ ...model, value: `openai-${model.id}` }))),
  ];
  const getCloudModel = (id: string) =>
    cloudModels.find((model) => model.id === id) ?? cloudModels[0];

  useEffect(() => {
    if (!hasRestoredFromStorage.current) {
      const savedModel = getSelectedModel();
      if (
        savedModel?.modelProvider === "ollama" ||
        savedModel?.modelProvider === "lmstudio"
      ) {
        setModelProvider(savedModel.modelProvider);
        setModelId(savedModel.modelId);
      } else if (
        aliyunModel &&
        (cloudProvider === "aliyun" || savedModel?.modelProvider === "aliyun")
      ) {
        setModelProvider("aliyun");
        setModelId(aliyunModel);
      } else {
        setModelProvider("openai");
        setModelId(getCloudModel(savedModel?.modelId ?? "").id);
      }
      hasRestoredFromStorage.current = true;
    }
  }, [aliyunModel, cloudProvider, setModelId, setModelProvider]);

  const displayData = modelsData || {
    localModels: [],
    downloadableModels: fallbackModels,
    showDownloadable: true,
  };

  const { localModels, downloadableModels, showDownloadable } = displayData;

  const ollamaModels = localModels.filter(
    (model) => model.provider === "ollama",
  );
  const lmStudioModels = localModels.filter(
    (model) => model.provider === "lmstudio",
  );
  const downloadableOllamaModels = downloadableModels.filter(
    (model) => model.provider === "ollama",
  );

  const createModelOption = (
    model: (typeof localModels)[0],
    isDownloadable = false,
  ) => ({
    id: model.id,
    label: model.name,
    displayLabel:
      model.provider === "ollama"
        ? `ollama ${model.name}`
        : `lm-studio ${model.name}`,
    icon: model.provider === "ollama" ? Cpu : Monitor,
    description: isDownloadable
      ? `Downloadable ${model.provider === "ollama" ? "Ollama" : "LM Studio"} model (will auto-download)`
      : `Local ${model.provider === "ollama" ? "Ollama" : "LM Studio"} model`,
  });

  const getCurrentModelValue = () => {
    if (modelProvider === "aliyun") return "aliyun";

    if (modelProvider === "ollama") {
      return `ollama-${modelId}`;
    }

    if (modelProvider === "lmstudio") {
      return `lmstudio-${modelId}`;
    }

    return `openai-${getCloudModel(modelId).id}`;
  };

  const getCurrentModelOption = () => {
    const currentValue = getCurrentModelValue();

    if (modelProvider === "aliyun") return { label: aliyunModel, icon: Bot };

    if (modelProvider === "openai") {
      const currentModel = getCloudModel(modelId);
      return {
        label: currentModel.label,
        icon: Bot,
      };
    }

    const localModel = localModels.find((model) => model.id === currentValue);
    if (localModel) {
      return {
        label: localModel.name,
        icon: localModel.provider === "ollama" ? Cpu : Monitor,
      };
    }

    const downloadableModel = downloadableModels.find(
      (model) => model.id === currentValue,
    );
    if (downloadableModel) {
      return {
        label: downloadableModel.name,
        icon: downloadableModel.provider === "ollama" ? Cpu : Monitor,
      };
    }

    return {
      label: t("selectModel"),
      icon: Bot,
    };
  };

  const handleModelChange = (value: string) => {
    if (value === "aliyun" && aliyunModel) {
      setModelProvider("aliyun");
      setModelId(aliyunModel);
      setSelectedModel("aliyun", aliyunModel);
      return;
    }

    if (value.startsWith("openai-")) {
      const selectedModelId = value.replace("openai-", "");
      const selectedModel = getCloudModel(selectedModelId);
      modelPickerLogger.info("Selected cloud model", {
        modelProvider: "openai",
        modelId: selectedModel.id,
      });
      setModelProvider("openai");
      setModelId(selectedModel.id);
      setSelectedModel("openai", selectedModel.id);
      return;
    }

    if (value.startsWith("ollama-")) {
      const model = value.replace("ollama-", "");
      const isDownloadableSelection = downloadableModels.some(
        (candidate) => candidate.id === value,
      );
      modelPickerLogger.info("Selected Ollama model", {
        modelProvider: "ollama",
        modelId: model,
        isDownloadableSelection,
      });
      if (isDownloadableSelection) {
        modelPickerLogger.info(
          "Selected a downloadable Ollama model suggestion; the server will download it on first use if needed",
          {
            modelProvider: "ollama",
            modelId: model,
          },
        );
      }
      setModelProvider("ollama");
      setModelId(model);
      setSelectedModel("ollama", model);
      return;
    }

    if (value.startsWith("lmstudio-")) {
      const model = value.replace("lmstudio-", "");
      modelPickerLogger.info("Selected LM Studio model", {
        modelProvider: "lmstudio",
        modelId: model,
      });
      setModelProvider("lmstudio");
      setModelId(model);
      setSelectedModel("lmstudio", model);
    }
  };

  return (
    <div className="min-w-0">
      {shouldShowLabel && (
        <label className="block text-xs font-medium text-muted-foreground">
          {t("textModel")}
        </label>
      )}
      <Select value={getCurrentModelValue()} onValueChange={handleModelChange}>
        <SelectTrigger className="h-8 w-auto max-w-full gap-2 overflow-hidden rounded-full border-border bg-background px-3 text-[13px] font-medium text-foreground transition-colors hover:bg-accent sm:h-9 sm:px-3.5 sm:text-sm">
          <div className="flex min-w-0 items-center gap-2">
            {(() => {
              const currentOption = getCurrentModelOption();
              const Icon = currentOption.icon;
              return <Icon className="h-4 w-4 flex-shrink-0" />;
            })()}
            <span className="truncate text-sm">
              {getCurrentModelOption().label}
            </span>
          </div>
        </SelectTrigger>
        <SelectContent className="w-80 max-w-[calc(100vw-1rem)]">
          {isLoading && !isInitialLoad && (
            <SelectGroup>
              <SelectLabel>{t("loadingModels")}</SelectLabel>
              <SelectItem value="loading" disabled className="overflow-hidden">
                <div className="flex min-w-0 max-w-full items-center gap-3">
                  <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin" />
                  <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    <span className="truncate text-sm">
                      {t("refreshingModels")}
                    </span>
                    <span className="line-clamp-2 whitespace-normal break-words text-xs leading-snug text-muted-foreground">
                      {t("checkingForNewModels")}
                    </span>
                  </div>
                </div>
              </SelectItem>
            </SelectGroup>
          )}

          <SelectGroup>
            <SelectLabel>{t("cloudModels")}</SelectLabel>
            {cloudOptions.map((model) => (
              <SelectItem
                key={model.value}
                value={model.value}
                className="overflow-hidden"
              >
                <div className="flex min-w-0 max-w-full items-center gap-3">
                  <Bot className="h-4 w-4 flex-shrink-0" />
                  <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    <span className="truncate text-sm">{model.label}</span>
                    <span className="line-clamp-2 whitespace-normal break-words text-xs leading-snug text-muted-foreground">
                      {model.description}
                    </span>
                  </div>
                </div>
              </SelectItem>
            ))}
          </SelectGroup>

          {ollamaModels.length > 0 && (
            <SelectGroup>
              <SelectLabel>{t("localOllamaModels")}</SelectLabel>
              {ollamaModels.map((model) => {
                const option = createModelOption(model);
                const Icon = option.icon;

                return (
                  <SelectItem
                    key={option.id}
                    value={option.id}
                    className="overflow-hidden"
                  >
                    <div className="flex min-w-0 max-w-full items-center gap-3">
                      <Icon className="h-4 w-4 flex-shrink-0" />
                      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                        <span className="truncate text-sm">
                          {option.displayLabel}
                        </span>
                        <span className="line-clamp-2 whitespace-normal break-words text-xs leading-snug text-muted-foreground">
                          {option.description}
                        </span>
                      </div>
                    </div>
                  </SelectItem>
                );
              })}
            </SelectGroup>
          )}

          {lmStudioModels.length > 0 && (
            <SelectGroup>
              <SelectLabel>{t("localLMStudioModels")}</SelectLabel>
              {lmStudioModels.map((model) => {
                const option = createModelOption(model);
                const Icon = option.icon;

                return (
                  <SelectItem
                    key={option.id}
                    value={option.id}
                    className="overflow-hidden"
                  >
                    <div className="flex min-w-0 max-w-full items-center gap-3">
                      <Icon className="h-4 w-4 flex-shrink-0" />
                      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                        <span className="truncate text-sm">
                          {option.displayLabel}
                        </span>
                        <span className="line-clamp-2 whitespace-normal break-words text-xs leading-snug text-muted-foreground">
                          {option.description}
                        </span>
                      </div>
                    </div>
                  </SelectItem>
                );
              })}
            </SelectGroup>
          )}

          {lmStudioModels.length === 0 && (
            <SelectGroup>
              <SelectLabel>LM Studio</SelectLabel>
              <SelectItem
                value="lmstudio-setup"
                disabled
                className="overflow-hidden"
              >
                <div className="flex min-w-0 max-w-full items-center gap-3">
                  <Monitor className="h-4 w-4 flex-shrink-0" />
                  <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                    <span className="line-clamp-2 whitespace-normal break-words text-sm leading-snug">
                      {t("startLMStudioToUseLocalModels")}
                    </span>
                    <span className="line-clamp-2 whitespace-normal break-words text-xs leading-snug text-muted-foreground">
                      {t("turnOnTheServerAndLoadAModel")}
                    </span>
                  </div>
                </div>
              </SelectItem>
            </SelectGroup>
          )}

          {showDownloadable && downloadableOllamaModels.length > 0 && (
            <SelectGroup>
              <SelectLabel>{t("downloadableOllamaModels")}</SelectLabel>
              {downloadableOllamaModels.map((model) => {
                const option = createModelOption(model, true);
                const Icon = option.icon;

                return (
                  <SelectItem
                    key={option.id}
                    value={option.id}
                    className="overflow-hidden"
                  >
                    <div className="flex min-w-0 max-w-full items-center gap-3">
                      <Icon className="h-4 w-4 flex-shrink-0" />
                      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
                        <span className="truncate text-sm">
                          {option.displayLabel}
                        </span>
                        <span className="line-clamp-2 whitespace-normal break-words text-xs leading-snug text-muted-foreground">
                          {option.description}
                        </span>
                      </div>
                    </div>
                  </SelectItem>
                );
              })}
            </SelectGroup>
          )}
        </SelectContent>
      </Select>
    </div>
  );
}
