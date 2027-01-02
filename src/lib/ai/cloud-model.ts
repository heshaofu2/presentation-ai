export type ModelProvider = "openai" | "aliyun" | "ollama" | "lmstudio";

type ModelEnv = {
  DASHSCOPE_API_KEY?: string;
  LLM_PROVIDER?: string;
  LLM_MODEL?: string;
  ARK_DEEPSEEK_MODEL?: string;
  ARK_API_KEY?: string;
  OPENAI_API_KEY?: string;
  OPENAI_BASE_URL?: string;
};

// The legacy "openai" selection follows the deployment's default cloud model.
export function cloudModel(
  env: ModelEnv,
  provider: "openai" | "aliyun" = "openai",
  modelId?: string,
) {
  const ark = env.ARK_DEEPSEEK_MODEL?.trim();
  const configured = env.LLM_PROVIDER?.trim();
  const model = env.LLM_MODEL?.trim();
  if (
    (configured || model) &&
    (!model || (configured !== "aliyun" && configured !== "ark"))
  ) {
    throw new Error("Set LLM_PROVIDER (aliyun or ark) and LLM_MODEL together.");
  }
  const key = env.DASHSCOPE_API_KEY?.trim();
  // An explicit server selection wins over older clients and saved selections.
  if (
    configured === "aliyun" ||
    (!configured &&
      (provider === "aliyun" || (key && !ark && !env.OPENAI_API_KEY?.trim())))
  ) {
    const selectedModel = model || "deepseek-v4.1-flash-1214";
    return {
      provider: "aliyun",
      modelId: selectedModel,
      apiKey: key,
      baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
      modelKwargs: {
        enable_thinking: /^deepseek-v4\.1-flash(?:-1017|-1214)?$/.test(selectedModel),
      },
    } as const;
  }
  const arkModel = model || ark;
  if (arkModel) {
    return {
      provider: "ark",
      modelId: arkModel,
      apiKey: env.ARK_API_KEY?.trim(),
      baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
      modelKwargs: { thinking: { type: "disabled" } },
    } as const;
  }
  return {
    provider: "openai",
    modelId: modelId || "gpt-4o-mini",
    apiKey: env.OPENAI_API_KEY?.trim(),
    baseUrl: env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    modelKwargs: {},
  } as const;
}
