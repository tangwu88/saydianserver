# 中国站发布传输耗时与离线增量试验 · 2026-12-13

## 结论及适用范围

优先给只改少量业务代码的版本试用按镜像内容增量预载。保持 CI、构建清单、发布锁、环境审批、备份、迁移、版本核验及回退流程。试验只读分析已有镜像和构建记录，在本机离线还原原包，未改生产配置、CI 工作流或线上服务。当前自动发布按摘要拉取镜像，本次耗时数据来自备用发布路径。

## 本次观察

本地分支和 origin/main 从 327d81272e4ad7d335051deb64c5a923b7d81dd1 开始。按 GitHub 日志计时，含排队及手动衔接的全流程约 54 分钟。

| 步骤 | 记录 | 时间 |
| --- | --- | --- |
| CI 验证、构建 | [verify](https://github.com/tangwu88/saydianserver/actions/runs/48991416538) | 作业日志约 9 分 21 秒，含 4 分 02 秒串行测试与构建 |
| 备用包导出 | [export](https://github.com/tangwu88/saydianserver/actions/runs/48992560621) | 约 54 秒 |
| 中国站下载与导入 | [import](https://github.com/tangwu88/saydianserver/actions/runs/48992715858) | 38 分 17 秒，373,162,341 字节，从第一块完成到最后一块 36 分 22 秒 |
| 中国站发布 | [deploy](https://github.com/tangwu88/saydianserver/actions/runs/48996692901) | deploy 作业约 94 秒 |

下载端已有 8 路并发，356 个分段完成，记录到一次重试。只增加重试次数难以降低耗时。

对中国站 1fafbc6 → 327d812 现场只读比较 docker image save 输出。API 的 11 层、管理端的 14 层内容未变，worker 的 8 层中 7 层未变。按压缩 blob 的 SHA-256 比对，新包 35 项中可复用 28 项。将 7 项变更与非 blob 元数据另打 tar 并 gzip -1 后为 88,725 字节。两次读取、比对及估算合计约 23 秒。这是当次差异内容的实测量，未包含增量指令、传输封装和完整还原，也未测线上增量发布耗时。

## 本地工具与复现

- `tools/runtime_image_delta.py` 只处理当前项目的 OCI 格式未压缩 docker-save tar。基线端输出摘要清单，构建端跳过重复的压缩 blob，保留原 tar 的所有其他字节。接收端按位置补回原内容，检查每个 blob、三组件标签、镜像 ID、配置与层引用和整包 SHA-256，检查通过才创建目标文件。无需解包到文件系统或访问网络。
- `tools/runtime_image_delta_test.py` 覆盖精确还原、目标文件保护、基线缺层、损坏、越界、截断、尾随数据、错误版本与摘要。
- 以下命令在隔离临时目录使用经原始校验和验证的历史包，所有输出路径须为空闲路径。跨主机时必须由受信构建独立提供目标原始 tar 哈希和目标清单，不能信任补丁附带的声明。这里为本地对照实验。

```sh
python3 -B tools/runtime_image_delta.py catalog base.tar base.json
python3 -B tools/runtime_image_delta.py pack base.json target.tar release-manifest.json patch.gz
expected=$(shasum -a 256 target.tar | cut -d' ' -f1)
python3 -B tools/runtime_image_delta.py restore base.tar patch.gz release-manifest.json "$expected" restored.tar
cmp target.tar restored.tar
```

| 历史版本 | 复用 | 基线清单 | 目标 tar | 实际增量包 | 本机生成 / 还原校验 | cmp |
| --- | --- | --- | --- | --- | --- | --- |
| 0fb78cc → 2d332fe | 18/35 | 2,380 B | 373,861,888 B | 217,283,911 B | 3.04 / 0.82 秒 | 一致 |
| 2d332fe → a60d164 | 13/35 | 2,380 B | 373,872,640 B | 294,264,929 B | 3.95 / 0.89 秒 | 一致 |

## 建议接入顺序与边界

1. 先在隔离环境试预载。上次成功发布时留存摘要清单，或在构建端留存上次 CI 镜像的摘要清单。按站点和版本索引。服务端从已核验的本地镜像导出基线。未命中必要内容即回退，无需跨境传旧包。
2. CI 生成补丁和受信目标 tar 哈希。优先试点 8 MiB 以内的补丁，封装后的总包仍须低于当前受限接收端 10 MiB 限制。现有 HTTPS 全包导入对包大小和格式有独立要求，不能把补丁直接当成原 ZIP 或 tar.gz 发过去。需单独适配预载接收与校验。
3. 先校验磁盘余量、目标版本、签发来源和文件完整性。预载只导入镜像，保持服务运行。导入后核对三组件 ID 与 revision，切换前在锁内复核部署基线。显式复用现有 offline_images 发布路径。超限或缺层时重走原镜像拉取或已验证全包导入，摘要错误则停止、记录并检查来源。
4. 大版本优先检查约 122 MB 的 API 依赖层和约 89 MB 的 worker 依赖层。隔离工作区构建输出、固定依赖层输入，验证代码改动不再连带重建依赖。长期可评估中国站同区域私有镜像仓库，在保留原镜像摘要的前提下按层同步。CI 中独立测试仅在隔离目录和独立数据库并行，同一工作区的根检查继续串行。
5. 仍待验证真实跨境增量传输、Docker load、回滚演练、并发发布与端到端耗时。未修改生产发布策略。

## 检查

- 阅读 AGENTS.md、docs/handoff.md 与最近实施记录，检查 git status --short --branch、git remote -v、git fetch origin --prune。
- 串行执行 pnpm typecheck、pnpm test、pnpm build、pnpm api:docs:check、pnpm contracts:client:check、pnpm tools:test，均通过。常规测试 3013 通过，153 跳过，工具 160 通过。此轮没有重跑独立数据库验收。
- python3 -B deploy/scripts/verify-runtime-artifact.test.py、python3 -B deploy/scripts/measure-image-layers.test.py 各通过 3 项。python3 -B tools/runtime_image_delta_test.py 通过 6 项。git diff --check 通过。
