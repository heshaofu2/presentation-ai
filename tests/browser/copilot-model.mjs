import http from "node:http";
const app = http.createServer(async (req, res) => {
  try {
    const raw = [];
    for await (const b of req) raw.push(b);
    const { messages, model, tools, stream } = JSON.parse(Buffer.concat(raw));
    if (stream)
      for (const m of messages) {
        if (
          Array.isArray(m.content) &&
          m.content.every((p) => p.type === "text")
        )
          m.content = m.content.map((p) => p.text).join("");
      }
    const user = messages.find((m) => m.role === "user");
    if (!stream) throw Error("Expected Pi streaming request");
    if (JSON.stringify({ messages, tools }).includes("revision"))
      throw Error("Leaked workspace revision");
    const context = JSON.parse(user.content);
    const { prompt } = context;
    const id = context.card.id;
    const last = messages.at(-1);
    const count =
      last.role === "tool" ? Number(last.tool_call_id.split("_")[1]) + 1 : 0;
    const names = tools.map((t) => t.function.name);
    if (
      !context.loadedSkills.includes("slides-author") ||
      !messages[0].content.includes("fixture instructions") ||
      names.includes("load_skill")
    )
      throw Error("Expected built-in guidance without an extra tool call");
    if (
      !names.includes("edit_block") ||
      context.scope.mode !== "deck" ||
      !names.includes("change_group") ||
      names.includes("view_slide")
    )
      throw Error("Invalid tool scope");
    let title,
      steps = [];
    if (prompt === "后台修改" || prompt === "取消测试") {
      title = "后台修改已完成";
      if (count === 0)
        await new Promise((resolve) => setTimeout(resolve, 1600));
      steps = [
        ["get_component_docs", { tags: ["CALLOUT"] }],
        [
          "write_dsl",
          {
            id,
            title,
            xml: '<H1>后台改稿</H1><CALLOUT variant="warning">示例</CALLOUT>',
          },
        ],
      ];
    }
    const overBudget = prompt === "整稿审阅超限";
    if (overBudget) {
      steps = [
        ["read_outline", { start: 0 }],
        ["read_slide", { id }],
      ];
    }
    if (prompt === "拆为三页") {
      title = "拆页已准备";
      steps = [
        [
          "change_group",
          {
            title,
            changes: [
              { op: "rewrite", id, xml: "<H1>Part one</H1>" },
              { op: "insert", after: id, xml: "<H1>Part two</H1>" },
              { op: "insert", after: id, xml: "<H1>Part three</H1>" },
            ],
          },
        ],
      ];
    }
    if (prompt === "页面结构错误") {
      steps = Array(3).fill([
        "write_dsl",
        {
          id,
          title: "Invalid layout",
          xml: "<H1>Example</H1><COMPARE><P>Invalid</P></COMPARE>",
        },
      ]);
    }
    if (prompt === "补上这一格") {
      title = "已准备好填写预览";
      steps = [
        [
          "edit_block",
          {
            id,
            title,
            operations: [
              {
                op: "text",
                ref: context.card.content[1].children[1].children[0].children[0]
                  .children[0].textRef,
                value: "Gamma",
              },
            ],
          },
        ],
      ];
    }
    if (prompt === "更换表头背景") {
      if (
        context.card.content[1].children[1].children[0].children[0].children[0]
          .text !== "Gamma"
      )
        throw Error("Follow-up lost draft");
      title = "已调整表头颜色";
      steps = [
        [
          "edit_block",
          {
            id,
            title,
            operations: [
              { op: "background", path: [1, 0, 1], color: "#eeeeff" },
            ],
          },
        ],
      ];
    }
    if (prompt === "审阅第 3、8、18、22 页") {
      title = "四处修改";
      steps = [3, 8, 18, 22].map((n) => [
        "write_dsl",
        {
          id: "s" + n,
          title: "Update " + n,
          xml: "<H1>Revised " + n + "</H1>",
        },
      ]);
    }
    if (prompt === "刚才采纳的页面再精简") {
      const ids = context.lastApplied?.slideIds;
      if (
        ids?.length !== 1 ||
        ids[0] !== context.outline[1].id ||
        !context.history.length
      )
        throw Error("Missing applied-page context");
      title = "精简完成";
      steps = [
        [
          "write_dsl",
          {
            id: ids[0],
            title,
            targetScope: "lastApplied",
            xml: "<H1>Short</H1>",
          },
        ],
      ];
    }
    if (prompt === "继续修改拆出的页面") {
      if (
        context.theme !== "mystique" ||
        context.total !== 3 ||
        context.outline[1].id !== id ||
        context.pending.length !== 1
      )
        throw Error("Incorrect continuation");
      title = "仅保留拆页并改标题";
      steps = [
        [
          "write_dsl",
          { id, title, xml: "<H1>Revised split</H1>", index: 0, count: 1 },
        ],
      ];
    }
    if (prompt === "整稿测试") {
      if (!context.outline || (!count && context.total !== 2))
        throw Error("Missing outline");
      if (!count) await new Promise((r) => setTimeout(r, 650));
      title = "整稿草稿完成";
      steps = [
        ["get_component_docs", { tags: ["STEPS"] }],
        [
          "change_group",
          {
            title: "Split example",
            changes: [
              {
                op: "rewrite",
                id: "a",
                xml: '<H1>Rewritten</H1><CALLOUT variant="warning">Do not merge names</CALLOUT>',
              },
              {
                op: "insert",
                after: "a",
                xml: '<H1>Added</H1><STEPS variant="arrow"><DIV><H2>Check</H2><P>Audit records</P></DIV></STEPS>',
              },
            ],
          },
        ],
        ["set_theme", { title: "Switch to ocean", theme: "ocean" }],
        [
          "write_dsl",
          {
            title: "Separate edit",
            id: "b",
            xml: "<H1>Other edit</H1>",
          },
        ],
      ];
    }
    if (prompt === "整稿测试" && count === 1) {
      const docs = JSON.parse(messages.at(-1).content);
      if (!docs.components.STEPS.attributes.variant.includes("arrow"))
        throw new Error("Missing editor component definition");
    }
    if (prompt === "整稿测试" && count >= 2 && !JSON.parse(last.content).ok)
      throw Error("Missing deck update");
    const [name, args] = steps[count] ?? [];
    const call = {
      id: "call_" + count,
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    };
    const answer = title ?? "能看到三列。";
    const message = {
      role: "assistant",
      content: name ? null : answer,
      ...(name ? { tool_calls: [call] } : {}),
    };
    const data = {
      id: "chatcmpl-test" + count,
      object: "chat.completion",
      created: 1654321000,
      model,
      choices: [
        { index: 0, finish_reason: name ? "tool_calls" : "stop", message },
      ],
    };
    if (name) call.index = 0;
    const chunk = (choices, usage) =>
      res.write(
        "data: " +
          JSON.stringify({
            ...data,
            object: "chat.completion.chunk",
            choices,
            usage,
          }) +
          "\n\n",
      );
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    chunk([{ index: 0, delta: message, finish_reason: null }]);
    chunk([
      { index: 0, delta: {}, finish_reason: name ? "tool_calls" : "stop" },
    ]);
    chunk([], {
      prompt_tokens: overBudget ? 130000 : 250,
      completion_tokens: 35,
      total_tokens: overBudget ? 130035 : 285,
      prompt_tokens_details: { cached_tokens: 128 },
    });
    res.end("data: [DONE]\n\n");
  } catch (e) {
    console.error(e.message);
    res.writeHead(500);
    res.end();
  }
});
app.listen(0, "127.0.0.1", () => console.log(app.address().port));
