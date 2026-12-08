import { assertModelIsConfigured, modelPicker } from "@/lib/modelPicker";

export async function runEditorModel(
  system: string,
  prompt: string,
  signal: AbortSignal,
) {
  assertModelIsConfigured("openai");
  const response = await modelPicker("openai").invoke(
    [
      ["system", system],
      ["human", prompt],
    ],
    { signal },
  );
  const text = response.text.trim();
  if (!text || response.response_metadata.finish_reason === "length") {
    throw new Error("The model did not return a complete edit.");
  }
  return text;
}
