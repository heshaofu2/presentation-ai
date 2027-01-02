import { createJiti } from "jiti";
import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";

const load = createJiti(import.meta.url, {
  alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) },
});
process.env.SKIP_ENV_VALIDATION = "1";
process.env.ARK_DEEPSEEK_MODEL = "ark-deepseek";
process.env.ARK_API_KEY = "test-ark";
process.env.DASHSCOPE_API_KEY = "test-aliyun";
delete process.env.LLM_PROVIDER;
delete process.env.LLM_MODEL;
const { modelPicker, assertModelIsConfigured } =
  await load.import("@/lib/modelPicker");

test("explicit Aliyun selection bypasses Ark and sends Flash parameters", async (t) => {
  let request;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    request = new Request(url, init);
    return Response.json({
      choices: [
        {
          index: 0,
          message: { role: "assistant", content: "ok" },
          finish_reason: "stop",
        },
      ],
    });
  });
  assertModelIsConfigured("aliyun");
  const result = await modelPicker("aliyun").invoke("test");
  assert.equal(result.text, "ok");
  assert.equal(
    request.url,
    "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
  );
  assert.equal(request.headers.get("authorization"), "Bearer test-aliyun");
  const body = await request.json();
  assert.equal(body.model, "deepseek-v4.1-flash-1214");
  assert.equal(body.enable_thinking, true);
  assert.equal(body.thinking, undefined);
});

const { cloudModel } = await load.import("@/lib/ai/cloud-model");

test("key alone enables Flash without displacing existing cloud defaults", () => {
  const env = { DASHSCOPE_API_KEY: " test-aliyun " };
  assert.equal(cloudModel(env).modelId, "deepseek-v4.1-flash-1214");
  assert.equal(cloudModel(env).apiKey, "test-aliyun");
  assert.equal(
    cloudModel({ ...env, OPENAI_API_KEY: "test" }).provider,
    "openai",
  );
  const ark = { ...env, ARK_DEEPSEEK_MODEL: "deepseek" };
  assert.equal(cloudModel(ark).provider, "ark");
  assert.equal(modelPicker("openai").model, "ark-deepseek");
  assert.equal(modelPicker("ollama", "local").model, "local");
  assert.equal(modelPicker("lmstudio", "local").model, "local");
  const custom = { ...ark, LLM_PROVIDER: "aliyun", LLM_MODEL: " qwen-flash " };
  const customModel = cloudModel(custom, "openai", "gpt-4o-mini");
  assert.equal(customModel.modelId, "qwen-flash");
  assert.deepEqual(customModel.modelKwargs, { enable_thinking: false });
  assert.equal(cloudModel(custom).provider, "aliyun");
});

test("a missing DashScope key never falls back to OpenAI credentials", () => {
  const env = { OPENAI_API_KEY: "test", DASHSCOPE_API_KEY: " " };
  assert.ok(!cloudModel(env, "aliyun").apiKey);
  assert.ok(
    !cloudModel({
      ...env,
      LLM_PROVIDER: "aliyun",
      LLM_MODEL: "deepseek-v4.1-flash-1214",
    }).apiKey,
  );
});

test("Copilot completes a streamed Aliyun thinking turn and tool follow-up", async () => {
  const { run } = await import("../scripts/pi-p0/loop.mjs");
  const requests = [];
  const result = await run(
    {
      slides: [
        { id: "a", content: [{ type: "h1", children: [{ text: "test" }] }] },
      ],
      page: 1,
      prompt: "Read the title.",
      theme: "mystique",
    },
    {
      ...cloudModel({ DASHSCOPE_API_KEY: "test-aliyun" }),
      skills: [],
      fetch: async (url, init) => {
        requests.push(new Request(url, init));
        const first = requests.length === 1;
        const deltas = first
          ? [
              { role: "assistant", reasoning_content: "test reasoning" },
              {
                tool_calls: [
                  {
                    index: 0,
                    id: "read-page",
                    type: "function",
                    function: { name: "read_slide", arguments: '{"id":"a"}' },
                  },
                ],
              },
            ]
          : [{ role: "assistant", content: "test" }];
        const data = [
          ...deltas.map((delta) => ({ delta, finish_reason: null })),
          { delta: {}, finish_reason: first ? "tool_calls" : "stop" },
        ]
          .map(
            (choice) =>
              "data: " +
              JSON.stringify({
                id: "test",
                model: "deepseek-v4.1-flash-1214",
                choices: [{ index: 0, ...choice }],
              }) +
              "\n\n",
          )
          .join("");
        return new Response(data + "data: [DONE]\n\n", {
          headers: { "content-type": "text/event-stream" },
        });
      },
    },
  );
  assert.equal(requests.length, 2);
  for (const request of requests) {
    assert.equal(
      request.url,
      "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    );
    assert.equal(request.headers.get("authorization"), "Bearer test-aliyun");
    const body = await request.json();
    assert.equal(body.model, "deepseek-v4.1-flash-1214");
    assert.equal(body.stream, true);
    assert.ok(body.tools.some((tool) => tool.function.name === "read_slide"));
    assert.equal(body.enable_thinking, true);
    assert.equal(body.thinking, undefined);
    if (request === requests[1]) {
      assert.equal(body.messages.at(-1).role, "tool");
      assert.equal(body.messages.at(-1).tool_call_id, "read-page");
    }
  }
  assert.equal(result.answer, "test");
});

test("switching the server pair overrides legacy keys and cached cloud selections", () => {
  const env = {
    ARK_API_KEY: "ark",
    ARK_DEEPSEEK_MODEL: "old",
    DASHSCOPE_API_KEY: "aliyun",
    OPENAI_API_KEY: "openai",
    LLM_PROVIDER: "aliyun",
    LLM_MODEL: "deepseek-v4.1-flash-1214",
  };
  const aliyun = cloudModel(env);
  assert.deepEqual(cloudModel(env, "openai", "ark-deepseek"), aliyun);
  assert.equal(aliyun.provider, "aliyun");
  assert.equal(aliyun.apiKey, "aliyun");
  assert.equal(aliyun.modelId, env.LLM_MODEL);
  assert.deepEqual(aliyun.modelKwargs, { enable_thinking: true });
  const ark = cloudModel(
    { ...env, LLM_PROVIDER: "ark", LLM_MODEL: "deepseek-v4-1-flash-261214" },
    "aliyun",
  );
  assert.equal(ark.provider, "ark");
  assert.equal(ark.apiKey, "ark");
  assert.equal(ark.modelId, "deepseek-v4-1-flash-261214");
  assert.deepEqual(ark.modelKwargs, { thinking: { type: "disabled" } });
  assert.equal(
    cloudModel({ ...env, LLM_PROVIDER: "", LLM_MODEL: "" }).modelId,
    "old",
  );
});

test("invalid configuration never selects an unintended provider", () => {
  for (const invalid of [
    { LLM_PROVIDER: "aliyun", LLM_MODEL: " " },
    { LLM_PROVIDER: "ark" },
    { LLM_MODEL: "deepseek-v4.1-flash-1214" },
    { LLM_PROVIDER: "typo", LLM_MODEL: "test" },
  ]) {
    assert.throws(
      () => cloudModel({ ...invalid, OPENAI_API_KEY: "test" }),
      /LLM_/,
    );
  }
});
