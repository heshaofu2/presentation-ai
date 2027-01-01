## 发布流程

推送到 `heshaofu2/presentation-ai` 的 `main` 后，GitHub Actions 运行现有测试并构建生产镜像，再通过受限 SSH 连接传输压缩镜像。阿里云核对镜像 ID 和提交，串行执行部署，切换前再次核对 `main` 的提交。

受限 SSH 入口先比对仓库和主机上两个脚本的联合 SHA-256。版本不一致时部署会在加载镜像前失败。发布机使用新镜像里的 `scripts/release-db.mjs` 检查待执行迁移，必要时建立恢复点，再在事务中执行迁移并检查关键字段、分享索引和写入保护。迁移失败时回滚本次事务，保留现有应用。

候选容器检查登录页和 Slides 接口，再用随机普通账号在容器内登录，创建私有文稿、保存标题、回读、访问文稿首页并核对数据库列表。探测结束会删除临时用户及关联数据。此检查需要开启邮箱密码登录。切换后复查 HTTPS 和业务探测，失败会恢复上一版应用并验证。首次升级时若旧镜像缺少业务探测脚本，回退后仅检查 HTTPS。应用回退保留已提交的数据库变更，所有迁移必须兼容上一版应用。

## 同步公开首页

公开首页由 Caddy 单独提供，应用镜像发布不会自动替换首页。发布「幻灯片」改名版本时，先备份主机上的 `/var/www/ppt.clarkhe.cn/index.html`。编辑器切换并通过检查后，用同一提交中的 [首页文件](../deploy/ppt.clarkhe.cn/index.html) 原子替换该文件，保留原有权限。若编辑器回退，同时恢复首页备份。

打开 [公开首页](https://ppt.clarkhe.cn/)，核对标题「幻灯片」、文案「让信息呈现更简单」和备案链接。点击「打开编辑器」，确认进入 `/presentation` 或登录页，页面名称与首页一致。

## 启用阿里云百炼

首次发布此版本前，按下方「首次接入及发布脚本升级」同步接收脚本。将北京地域的 `DASHSCOPE_API_KEY` 放入主机的 `/opt/presentation-ai/.env`，发布脚本会同时传给 Web 和 Worker。请勿把密钥写入仓库、镜像或发布日志。

Web 通过主机 Compose 的 `env_file: .env` 加载配置，Worker 通过发布脚本的变量清单加载。保留各自的密钥，选择下列一组变量，统一指定文稿生成、编辑和 Copilot 的云端模型。

| 服务商 | LLM_PROVIDER | LLM_MODEL 示例 | 所需密钥 |
| --- | --- | --- | --- |
| 阿里云百炼 | `aliyun` | `deepseek-v4.1-flash-1214` | `DASHSCOPE_API_KEY` |
| 火山方舟 | `ark` | `deepseek-v4-1-flash-261214` | `ARK_API_KEY` |

先确认账号已开通目标模型，验证流式生成和工具调用。备份原配置，避开发布和正在生成、排队或运行的任务。修改 `/opt/presentation-ai/.env` 后在该目录执行以下命令，复用现有镜像。重建时服务会短暂中断。

```bash
docker compose config --quiet
docker compose run --rm --no-deps -T worker node build/copilot.mjs --check
docker compose up -d --no-deps --no-build --pull never --force-recreate --wait app worker
```

用测试文稿分别生成大纲和编辑页面，核对 Web 与 Worker 日志中的服务商、模型和执行结果。失败时恢复原配置后重做检查和重建。两个变量须同时设置或同时留空。留空时保留原有方舟或 OpenAI 默认值，仅有百炼密钥时使用百炼 Flash 1214。

## Copilot 首次上线

发布前先确认[当前交付范围与试用计划](presentation-agent.md#交付范围与进度)。本次需要更新生产机接收脚本。只合并应用代码会触发脚本摘要保护，无法完成升级。

1. 从待合并的最终提交核对下方安装步骤，保留原脚本备份。在主机上安装经过审核的接收脚本，核对备份脚本是否与同一提交一致。保留主机自己的 `compose.yaml`、`.env`、数据库、存储服务与卷。不要用仓库本地 Compose 替换生产基础文件。
2. 需要试用 `slides-author` 时，发布前将审核过的 `SKILL.md` 与必要的 `references/*.md` 放在部署目录的 `copilot-skills/slides-author/` 下，确保容器内 node 用户能读取。不复制脚本、个人配置、访问令牌或整个本机 Skill 目录。首次切换时将该目录的实际内容登记为旧版，随后 Web 和 Worker 共同只读挂载版本目录。按[插件接入说明](copilot-plugin.md)部署接收器及配置独立发布密钥。
3. 接收脚本在覆盖文件中增加独立的 `worker` 服务，直接使用与 Web 一致的镜像和部署目录环境中的数据库、模型、对象存储配置。检查 `docker compose config --quiet`，不要输出明文环境。两项增量迁移分别建立任务表和工作模式字段。旧任务默认为单页。
4. 切换前运行候选 Worker 的 `--check`，检查数据库任务表、已配置的方舟或百炼凭据及 Skill 可读性，不会领取任务、调用模型或写入文稿。切换后复查同一入口及 Web 业务探测。配置检查不能代替真实推理，使用授权测试账号在私有副本上走完关页、恢复和接受。
5. 回退前先阻止新任务入队并等待当前工作完成。如旧覆盖文件没有 Worker，在切回旧文件前停止新 Worker，避免它继续消费队列。若旧文件含 Worker，按匹配的一对 Web 与 Worker 镜像恢复。保留新表和用户数据，核对尚未接受的任务。故障自动回退也按上一版是否包含 Worker 处理。


## 首次接入及发布脚本升级

在合并本次发布流程变更前，在阿里云以管理员身份从审阅过的同一提交安装两个脚本。安装期间暂停其他发布。保留 `/opt/presentation-ai` 下的生产 Compose 配置。发布机需要 Docker Compose、`curl`、`flock`、`mountpoint` 和 Python 3。

```bash
install -o root -g root -m 0750 scripts/backup-database.sh /usr/local/sbin/presentation-db-backup
install -o root -g root -m 0750 scripts/deploy-aliyun.sh /usr/local/sbin/presentation-ai-release
printf 'status\n' | /usr/local/sbin/presentation-ai-release
```

后续只有这两个主机脚本发生变化时需要重新同步。应用和新增迁移随镜像发布。

GitHub 的 `production` environment 只允许 `main` 分支，使用以下凭据和变量。

| 名称 | 用途 |
| --- | --- |
| `ALIYUN_DEPLOY_KEY` | SSH 专用私钥，存为 environment secret。 |
| `ALIYUN_DEPLOY_HOST` | 阿里云公网地址。 |
| `ALIYUN_DEPLOY_USER` | 可运行固定发布命令的 SSH 用户。 |
| `ALIYUN_DEPLOY_KNOWN_HOSTS` | 从可信 SSH 会话核对的服务器公钥行。 |

在对应用户的 `authorized_keys` 中给部署公钥加上 `restrict,command="sudo -n /usr/local/sbin/presentation-ai-release"`。发布命令从 SSH 标准输入接收提交 SHA、两个脚本的联合校验值、镜像 ID 和压缩镜像。

## 添加数据库迁移

在 `prisma/release/` 按连续四位序号追加 SQL 文件。历史文件及顺序由数据库中的 `presentation_release.migrations` 记录并校验。首次接入会执行已有的幂等迁移。每个文件只写事务体。对 SQL 的风险分类由提交者和审查者确认。

- 兼容性变更用 `0007-description.safe.sql`，例如新增可空列。部署无需额外全库备份。
- 数据改写、删除和类型变更用 `0007-description.backup.sql`。同批待执行迁移中有一项需要备份，就在迁移前备份一次。旧版仍依赖的字段要分阶段移除。
- 新增文件后在本地运行 `bash tests/release-database.sh origin/main`。CI 用 PR 基线的 Prisma 模型建隔离库，经同一入口升级，再用 Prisma 对照目标模型。浏览器测试覆盖登录、新建、列表回读和保存。

## 数据库备份

首次成功切换后启用 `presentation-db-backup.timer`。每天北京时间 03:00 备份 PostgreSQL，和部署共用一把锁。日常备份写到 `backups/daily`，高风险迁移前写到 `backups/pre-migration`。归档以私有权限创建，完整读取验证后才发布，成功备份时清理超过七天的自动归档。图片等对象存储需另行备份。

异机副本使用管理员提供的独立挂载点。先将受限的远程备份存储挂载到发布机，再把挂载点绝对路径单独一行写到 `/opt/presentation-ai/backup-mount`，仅允许管理员修改。程序复制到挂载点下的 `presentation-ai/`，逐字节校验后发布。未指定目标时只生成本机备份并记录提示。配置后若挂载丢失、复制或校验失败，备份任务会报错，高风险发布会在迁移前中止。

在发布目录用 `flock -w 60 .ark-deploy.lock /usr/local/sbin/presentation-db-backup daily` 验证本机和异机副本。用 `journalctl -u presentation-db-backup.service` 查看结果。定期从异机取回归档，在全新隔离库执行 `pg_restore --exit-on-error --single-transaction -d "$RESTORE_DATABASE" < "$DUMP_FILE"` 并核对文稿及历史记录。生产恢复前先确认目标版本及需要保留的新写入。

## 人工恢复

当前镜像记录在 `/opt/presentation-ai/compose.override.yaml`。上一版自动部署的配置保存在 `compose.release.previous.yaml`。需要回到上一版时，在服务器以管理员身份持有 `.ark-deploy.lock`，先另存当前覆盖文件，再将上一版配置复制为 `compose.override.yaml`。要恢复首次自动部署前的版本，则移走覆盖文件，Compose 会使用原有的 `compose.yaml`。

用 `docker compose up --detach --no-deps --no-build --pull never app` 更新应用，随后检查 HTTPS 登录页。修改服务器解包或切换逻辑时，同时更新仓库中的脚本和服务器上的已安装脚本。

## 文稿版本与恢复

首次启用版本化保存前，备份数据库与对象存储，并在隔离实例验证恢复。将本版发布脚本安装到服务器原有路径后再发版。提醒仍在编辑的用户复制尚未保存的修改。发布脚本在候选检查前增加版本字段和历史表，同时开启数据库写入保护。回退到旧镜像后文稿编辑受保护，应恢复支持版本校验的镜像再开放编辑。

在服务器的部署目录运行 `/usr/local/sbin/presentation-history list <文稿ID>` 可查看历史记录。按 `previousAt` 选择要恢复的版本，执行 `/usr/local/sbin/presentation-history restore <文稿ID> <requestId>`，在原账号下打开返回的私有副本核对。图片使用备份中相同的对象键。`presentation-history-prune.timer` 每小时清理历史，24 小时内保留全部，超过 24 小时保留每天最后一次写入前的快照，7 天后清理。

本地回归可在已安装项目依赖的工作区执行 `tests/browser/run-autosave.sh`。它使用一次性 PostgreSQL 和 rclone S3 容器，优先测试已有生产构建。可用 `pnpm exec playwright-core install chromium` 安装浏览器，也可以通过 `CHROMIUM_PATH` 指定本机 Chromium 可执行文件。

### 文稿回收站

发布脚本通过 `0001-presentation-revisions.safe.sql` 给已有文稿增加可空的 `trashExpiresAt` 字段和索引，存量文稿保持可见。删除操作关闭公开分享，将文稿移入 Trash。所有者可在 30 天内通过 Restore 恢复原文稿及收藏，恢复后文稿为私有，原编辑地址不变。旧编辑页需要刷新。文稿历史仍按原 7 天策略清理。

到期后立即停止提供恢复。现有的 `presentation-history-prune.timer` 每小时清理到期文稿及关联的历史、收藏和导入记录，保留可能由多份文稿共用的存储对象。回退到不识别回收站的旧版应用会让未清理的文稿重新出现在所有者的列表里，旧版删除也会直接物理删除文稿。

## 国内账号首次发布

1. 先备份数据库与对象存储，并保留原有 `AUTH_SECRET` 或 `NEXTAUTH_SECRET`。按首次接入流程安装主机脚本。
2. 新脚本在启动候选版本之前运行 `prisma/release/0002-phone-accounts.safe.sql`。它首次增加 `aiEnabled` 时保留存量用户的 AI 权限，随后将默认值置为关闭。重复执行不会改变已分配的权限。旧库必须先执行此迁移，不能先用 `db push` 添加字段。
3. 初次切换保持 `PRESENTATION_PASSWORD_LOGIN=1`、`PRESENTATION_SMS_LOGIN=0`、`PRESENTATION_PUBLIC_SIGNUP=0`、`PRESENTATION_GOOGLE_LOGIN=0`。先用已有账号检查登录、文稿、图片和个人导入密钥。保留管理员密码登录，默认关闭管理员短信登录。
4. 在上线短信之前确认域名、HTTPS、`NEXTAUTH_URL`、备案和运营主体。通过 `PRESENTATION_ACCOUNT_CONTACT` 提供真实的运营主体与申诉联系方式。审核 `/auth/policy` 的中英文协议、数据保存及删除流程，协议变更时同步更新 `src/lib/account.ts` 中的版本。现有 `dataRegion=CN` 是账号归属标记，实际存储、模型及上传服务的数据流向需单独核实。
5. 在服务器配置阿里云号码认证的最小权限凭据 `ALIYUN_SMS_ACCESS_KEY_ID`、`ALIYUN_SMS_ACCESS_KEY_SECRET`，仅授权 `SendSmsVerifyCode` 和 `CheckSmsVerifyCode`。使用配套的赠送签名 `ALIYUN_SMS_SIGN` 和含 `code`、`min` 变量的赠送模板 `ALIYUN_SMS_TEMPLATE`。密钥仅通过部署环境注入。仅当反向代理覆盖转发头且应用禁止直连时，设置 `PRESENTATION_TRUST_LOGIN_PROXY=1`，否则所有来源共用 IP 限额。
6. 经授权后先单独开启 `PRESENTATION_SMS_LOGIN=1`，保持注册关闭。用指定普通邮箱测试账号验证密码及新手机号，绑定后用短信回登并核对原文稿。仅在验收通过后再开启 `PRESENTATION_PUBLIC_SIGNUP=1`。变更环境变量后重建应用容器，无需重建数据库。出现异常先关闭注册开关，存量手机号仍能登录。若关闭短信服务，纯手机账号将无法登录。旧镜像不执行新增的权限检查，不能用旧镜像继续对外提供注册后的服务。

指定管理员需要短信登录时，在生产环境设置 `PRESENTATION_ADMIN_SMS_USER_ID` 为该账号的用户 ID，继续保留 `PRESENTATION_PASSWORD_LOGIN=1` 和 `PRESENTATION_SMS_LOGIN=1`，然后重建应用容器。账号需已绑定并验证手机号。短信登录沿用验证码和限额校验，邮件密码登录仍然可用。清空该 ID 并重建应用容器后，该管理员的短信登录及已有短信会话失效。

### 费用和验证

同一号码发送间隔 60 秒，滚动 1 小时 5 次、24 小时 10 次。每个 IP 每小时最多 30 次。该号码 24 小时前两次或 IP 1 小时前五次之后要求图形验证。图形验证 3 分钟失效，短信验证 5 分钟失效，最多尝试 5 次。全站滚动 24 小时限额通过 `PRESENTATION_SMS_DAILY_LIMIT` 设置，默认 200。发送前预留额度，供应商报错也占用额度，达到 80% 和 100% 时应用输出不含号码的告警。另在云平台配置费用预警。

本地安装依赖并构建后执行 `tests/browser/run-accounts.sh`。脚本创建一次性 PostgreSQL，通过独立 Node 进程预加载模拟短信服务，校验账号生命周期、权限和草稿恢复。生产镜像不包含这个模拟脚本。另运行 `tests/browser/run-autosave.sh` 验证旧邮箱登录、保存及历史恢复。

### 账号管理命令

在部署目录运行下列命令。先查找用户，再使用其不可变 ID 操作。为避免号码出现在进程参数和终端历史中，通过隐藏输入传入手机号或邮箱。

```bash
read -rs account
printf '%s' "$account" | docker compose exec -T app node scripts/account.mjs lookup
unset account
docker compose exec -T app node scripts/account.mjs show USER_ID
docker compose exec -T app node scripts/account.mjs ai-on USER_ID
docker compose exec -T app node scripts/account.mjs ai-off USER_ID
docker compose exec -T app node scripts/account.mjs disable USER_ID
docker compose exec -T app node scripts/account.mjs enable USER_ID
docker compose exec -T app node scripts/account.mjs sms
docker compose exec -T app node scripts/account.mjs pending
docker compose exec -T app node scripts/account.mjs reject-closure USER_ID
docker compose exec -T app node scripts/account.mjs approve-closure USER_ID
```

普通退出登录保留 Skill 导入密钥。停用和换号都会撤销已有会话和密钥，重新启用不会恢复旧凭据。账号角色和 AI 授权分开管理，管理员始终具有 AI 权限。原号码不可用时按运营方的人工申诉流程核实归属，禁止只凭新号码自动合并账号。

注销申请可在审核前撤回。批准注销仅适用于有待处理申请的普通用户，操作不可撤回。批准会清除账号身份字段和第三方登录关联、撤销凭据、关闭文稿和主题公开状态。文稿、历史和存储对象不在该命令中自动物理删除，运营方需按核定的数据保留和删除规则另行处理。按用户保存的浏览器草稿仍在原设备上，共用电脑应使用独立浏览器配置。
