## 验证范围

这是单页、离线文稿副本上的 Node Worker 验证入口。真实推理需要连接方舟，编辑过程无需浏览器、Web 服务、登录态和数据库。不会写入正式文稿。它复用当前工作树的编辑器 DSL、编译器、草稿投影和 Skill 发现工具。需要先安装本工作树的开发依赖，使用 Node 22.19 以上或 Node 24。

## 输入与运行

准备只供当前用户读取的 JSON 文件。`slides` 使用编辑器原始页面结构，`page` 从 1 起算。可带 `customization`。

```json
{
  "title": "示例课",
  "theme": "daktilo",
  "language": "zh",
  "page": 1,
  "slides": [
    { "id": "demo", "content": [{ "type": "h1", "children": [{ "text": "举个例子" }] }] }
  ],
  "prompt": "补一个课堂案例，说明数据库变更的影响和处理步骤"
}
```

```sh
node --test tests/pi-p0.test.mjs
```

上述测试以合成的流式响应覆盖越界写入、非法 XML、参数截断、过期引用、同轮跨页写入和冲突、缓存计数与检查点恢复，不消耗模型调用。真实推理通过运行环境提供 `ARK_API_KEY`、`ARK_DEEPSEEK_MODEL`。设置 `COPILOT_SKILL_PATHS` 指向受信任的安装目录。勿在仓库内保存密钥或原始课件。

```sh
umask 077
export COPILOT_SKILL_PATHS="$HOME/.agents/skills/slides-author"
node scripts/pi-p0/run.mjs "$RUN_DIR/snapshot.json" "$RUN_DIR/checkpoint.json" > "$RUN_DIR/result.json"
```

`RUN_DIR` 为单次验证的私有目录。中断后使用相同快照和检查点重启。已完成的任务直接返回结果。新实验使用全新目录，避免复用既有回执。检查点包含原始消息、工具结果及草稿，只能从可信本地文件恢复，不可接受外部上传。指纹检查输入、模型和技能目录元信息，复测时还应固定 Skill 正文与编辑器代码版本。

## 如何核验

- `result.json` 记录状态、目标页原生节点、修订号、逐轮工具、Token、耗时和终答。`input` 已含缓存。重启后的 `ms` 仅统计本次执行，累计用量读取 `rounds`。
- 模型自行选择读取 Skill 与组件、局部编辑或重构。只允许写目标页。P0 无图片资产库，不负责最终保存或渲染。
- 本地检查点为每个完整轮次原子替换的文件，单进程独占。写入前中断可能再次发起同一轮推理。完整消息仅适用于本次短任务。正式版的授权、租约、任务恢复和草稿审阅见[运行文档](../../docs/presentation-agent.md)。
- 单次结果仅验证端到端可行性。框架本身的成本对照还需固定工具、上下文、视觉策略和相同样本，重复评估。
