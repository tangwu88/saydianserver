# 中国站增量更新接入 · 2026-12-13

## 范围与验收方法

起点为 main 与中国站双 readiness 的 327d81272e4ad7d335051deb64c5a923b7d81dd1。授权仅发布中国站，本次提交带 [deploy cn only]。合入本地离线原型 350aa2b，无业务代码、数据库结构、账号及业务开关改动。上次备用下载与导入用时 38 分 17 秒，见[离线对照](2026-12-13-cn-runtime-delta-pilot.md)。

- `.github/workflows/ci.yml` 在中国站自动发布开启时读取线上 revision，无法读取时以主线推送前的 SHA 为候选。只用经过格式检查且从 origin 取得的版本。保持原三组件构建、测试、发布和清单不变。完整基线仅在构建机及服务器本地使用。
- `deploy/scripts/component-cache.mjs` 在常规缓存未命中时，按上一版交付脚本重新计算组件指纹。当前源代码、依赖、Dockerfile 和构建参数仍须匹配。核对仓库摘要、平台、指纹及原 revision 后方可复用文件层。三组件在本次变更下均可复算出 327d812 的原输入指纹。
- `tools/build-runtime-delta.sh` 和 `tools/runtime_image_delta.py` 分别生成和验证压缩 blob 补丁。新包做 SHA-256 校验、cmp 和真实 Docker load，随后核对三个镜像 ID。CI 独立上传仅保留一天的中国站补丁，原发布清单与完整导出路径分离。
- `.github/workflows/deploy-production.yml` 只对自动发布读取同一 CI run 与 SHA 的增量制品。补丁上限 8 MiB，整体仍受 receiver 的 10 MiB 限制。手动发布不自动使用补丁。
- `deploy/scripts/ci-registry-login.sh`、`deploy-unified.sh` 和 `load-runtime-delta.sh` 在同一发布锁内执行，先检查迁移历史与空间，核对当前容器及安装清单，导出基线并还原原始 tar。核对每个 blob 与整包摘要，导入后验证三组件 ID 和标签，再进入原来的备份、迁移检查、切换及回滚流程。临时 tar 退出时清理。原受限 SSH 入口无需修改。
- `docs/handoff.md` 更新交接说明。仓库变量 `CN_RUNTIME_DELTA=false` 可恢复按摘要拉取。基线版本变化、缺少必要内容、补丁超限时可走原路径。完整性错误、运行容器与已验收清单不一致或空间不足时停止。手动恢复仍要求同 SHA 的原始已验证镜像。

## 本地检查与现场证据

- 读取 AGENTS.md、docs/handoff.md、近期实施记录。执行 git status --short --branch、git remote -v、git fetch origin --prune、git diff --cached --check。只提交本轮文件。
- `python3 -B tools/runtime_image_delta_test.py` 通过 6 项。新增 `python3 -B deploy/scripts/load-runtime-delta.test.py` 通过 12 项，使用模拟 Docker，包含基线缺失、输入损坏、空间不足、导入失败等。组件缓存、认证分流和流程检查见相邻 .test.mjs 与 tools/tooling.test.mjs。
- 两个 workflow 已解析，内联命令和外部脚本通过 bash -n。初次工具检查的断言仍匹配旧目录，已改为检查独立制品目录 china-delta，重新串行验证 pnpm typecheck、pnpm test、pnpm build、pnpm api:docs:check、pnpm contracts:client:check、pnpm tools:test 及两组原镜像 Python 检查。
- 实际增量验收必须同时出现 runtime_delta_prepared、runtime_delta_verified 和相同 revision 的双 readiness，并核对服务端切换与 CI 总耗时。只看到 CI 成功或镜像已导入均不足以判定增量发布完成。现场结果单独记录，避免仅为写入耗时再次自动发布。
