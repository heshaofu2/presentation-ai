## 发布流程

推送到 `heshaofu2/presentation-ai` 的 `main` 后，GitHub Actions 运行现有测试并构建生产镜像。镜像以提交 SHA 打标签，部署时使用 GHCR 返回的镜像摘要。阿里云串行执行部署，切换前再次核对 `main` 的提交。

服务器先在临时本地端口启动候选容器，检查登录页以及 Slides 校验和图片接口能否访问生产数据库。候选通过后，Compose 更新 `app`。Caddy 的 HTTPS 登录页检查失败时，脚本恢复上一个应用版本。单实例切换时可能出现短暂中断。

PostgreSQL 和对象存储沿用现有容器及持久卷。需要改动数据库时，先执行向后兼容的版本化变更，保证新旧应用都能使用该结构。

## 首次接入

保留服务器 `/opt/presentation-ai` 下的现有生产 Compose 配置。在阿里云以管理员身份把 `scripts/deploy-aliyun.sh` 安装为 root 所有的 `/usr/local/sbin/presentation-ai-release`。发布机需要 Docker Compose、`curl`、`flock` 和 Python 3。

GitHub 的 `production` environment 只允许 `main` 分支，使用以下凭据和变量。

| 名称 | 用途 |
| --- | --- |
| `ALIYUN_DEPLOY_KEY` | SSH 专用私钥，存为 environment secret。 |
| `ALIYUN_DEPLOY_HOST` | 阿里云公网地址。 |
| `ALIYUN_DEPLOY_USER` | 可运行固定发布命令的 SSH 用户。 |
| `ALIYUN_DEPLOY_KNOWN_HOSTS` | 从可信 SSH 会话核对的服务器公钥行。 |

在对应用户的 `authorized_keys` 中给部署公钥加上 `restrict,command="sudo -n /usr/local/sbin/presentation-ai-release"`。发布命令从 SSH 标准输入接收提交、镜像摘要和当前任务的 GHCR 凭据。服务器拉取镜像后注销临时凭据。

第一次推送工作流到 `main` 时，同一次推送需要包含已上线的 DeepSeek、Slides 导入和图片上传代码。在 Actions 查看构建和部署结果，并通过 HTTPS 完成一次登录与文稿编辑保存。

## 人工恢复

当前镜像记录在 `/opt/presentation-ai/compose.override.yaml`。上一版自动部署的配置保存在 `compose.release.previous.yaml`。需要回到上一版时，在服务器以管理员身份持有 `.ark-deploy.lock`，先另存当前覆盖文件，再将上一版配置复制为 `compose.override.yaml`。要恢复首次自动部署前的版本，则移走覆盖文件，Compose 会使用原有的 `compose.yaml`。

用 `docker compose up --detach --no-deps --no-build --pull never app` 更新应用，随后检查 HTTPS 登录页。修改服务器解包或切换逻辑时，同时更新仓库中的脚本和服务器上的已安装脚本。
