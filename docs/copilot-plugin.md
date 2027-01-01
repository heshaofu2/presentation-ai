## 两个仓库的分工

`heshaofu2/slides-author` 提供 `copilot.json` 清单与 Skill 专业指导。其独立工作流校验 PR，仅在受信的 `main` 推送或从该分支手动触发时发布。服务端只接收只读文本和清单。专业规则更新无需重建编辑器，内置工具变更仍走应用发布。

`presentation-ai` 的 Web 在任务入队时把已生效的插件摘要、来源提交、权限与发布序号存入原有任务快照。Worker 读取该摘要对应的文件并核验内容。从同一任务恢复时仍读原版本。再次输入创建新任务，沿用所选草稿和最新可用插件。若版本不可读或摘要不符，任务失败，禁止静默换版。

## 首次启用

1. 先在测试环境验证两个仓库的构建。确认生产机保留了已审核的 `/opt/presentation-ai/copilot-skills/slides-author/`。备份原主机发布脚本、Compose 覆盖文件及旧 Skill。暂停接收新 Copilot 请求，等待运行中和排队中的旧任务结束。本次使用已有 JSON 快照，不新增数据库表。
2. 按[应用发布说明](aliyun-deployment.md#首次接入及发布脚本升级)更新应用接收脚本，另将同版 `scripts/copilot-plugin-host.sh` 安装到 `/usr/local/sbin/copilot-plugin-host`，归 root 所有，权限 0750。主机需支持 flock、timeout、Docker Compose 的 !override，官方镜像的 node 用户为 UID 1000。限制插件发布账号，仅给它运行下文固定接收命令的 sudo 权限。
3. 先发布编辑器。已有静态目录时，发布脚本在隔离的候选镜像中读取旧版实际可见的说明和参考，记录为 `legacy` 和内容摘要，Git 提交留空。新旧任务不能混用检查点。检查到未绑定版本的活动任务会阻止首次切换。Web 与 Worker 同时只读挂载 `/opt/presentation-ai/copilot-plugins/`，共用 `COPILOT_PLUGIN_DIR`。只有受限接收命令可写入。没有静态目录且没有版本目录时，应用仍可无插件启动，需先准备审核过的基线再接入。
4. 检查 `sudo /usr/local/sbin/copilot-plugin-host status` 与 Worker 的 `--check`，确认旧版可服务，再恢复接单。若切换失败，按应用发布流程恢复同版 Web、Worker、原覆盖文件及主机脚本。保留原 Skill 和版本目录。不要把旧 Worker 接到尚未处理完的新版任务队列。
5. 在私有仓库建立限定 `main` 的 `copilot-production` 环境。使用插件专属密钥，禁止复用应用发布密钥。配置环境变量 `PLUGIN_HOST`、`PLUGIN_USER`、从可信渠道核对的 `PLUGIN_KNOWN_HOSTS` 和环境密钥 `PLUGIN_KEY`。公钥使用强制命令，SSH 只传标准输入，不接受客户端命令。该账号不得持有应用发布、审批或 Docker 权限。

```text
restrict,command="sudo -n /usr/local/sbin/copilot-plugin-host receive" ssh-ed25519 <专用公钥>
```

6. 再合并插件仓库或在其 `main` 运行工作流。首次安装需要管理员批准。GitHub 步骤成功代表包已被接收，查看返回的 `decision` 确认已生效还是待审。

## 日常更新与授权

管理员通过服务器命令管理授权。在终端查看清单和候选提交，核对 `pending.commit`、`added` 与实际改动。审批参数是当前候选的完整 `pending.id`，只执行符合决定的那条命令。

```sh
sudo /usr/local/sbin/copilot-plugin-host status
sudo /usr/local/sbin/copilot-plugin-host approve <候选内容摘要>
sudo /usr/local/sbin/copilot-plugin-host reject <候选内容摘要>
```

- `registry.json` 保存 active、pending、latest 和 decision。版本保存在 `versions/<摘要>.json`，按提交和发布序号区分。写入临时文件后原子重命名，接收与管理员操作共用主机发布锁。不要并发直接调用底层 Node 命令。
- 读取当前授权文稿、组件规范、主题目录与按需参考属于基础能力。编辑、整页重写、增删移动、主题变更分别声明。组合操作逐项检查，不可绕过单项限制。整个 Plugin 共用权限，权限不变或收窄时自动生效。未知工具直接拒绝，申请已支持的新权限时继续使用完整旧版。
- 新候选替换旧候选。审批旧摘要会失败。重复投递同一发布不会重复切换，序号过旧会被拒绝。保持 GitHub 工作流身份和 run number 的连续性，修复被拒包后用新的运行重新发布。
- 切换后用一份私有测试稿验证，查看侧栏提交号和服务端进度中的 `plugin`、`pluginDigest`。通过 GitHub 撤回错误提交后，修复版仍走同一校验和授权流程。回退不撤销已接受的文稿修改。
- 本版保留历史包以便任务恢复。无需为每个用户复制版本目录，文件不含用户文稿、任务或密钥。保留旧版本时监测磁盘空间，不要删除活跃、候选和可恢复任务引用的文件。若注册表损坏，先恢复已核对的备份。

## 本地验收

在应用仓库根目录执行 `node scripts/copilot/build.mjs` 生成接收器与 Worker。设置 `COPILOT_PLUGIN_DIR` 为新建测试目录的绝对路径，清空 `COPILOT_SKILL_PATHS`。用插件仓库的 `python3 -B copilot_release.py <提交号> <递增序号>` 生成 JSON，作为 `node build/plugin.mjs receive` 的标准输入，使用 `approve` 加摘要确认。Web、Worker 和命令行必须指向同一份测试注册表。生产环境仅使用受限主机入口。

运行 `node --test tests/*.test.mjs` 和 `bash tests/browser/run-autosave.sh`，覆盖版本校验、权限、真实中断恢复、跨页拆分与用户隔离。浏览器回归使用本机模型桩，不调用付费模型。
