# 海外乘用车市场资讯平台本地 Demo

这是一个本地部署、真实落库的市场资讯与内部资料管理 Demo。它不再使用浏览器内存或静态 Mock 状态，也不提供对话式 AI 助手。

## 一键启动

要求 Docker Desktop 已启动。

```bash
./scripts/start.sh
```

访问：

- 业务系统：<http://127.0.0.1:8080>
- 独立系统后台：<http://127.0.0.1:8080/system-admin>
- 健康检查：<http://127.0.0.1:8080/api/health>

演示账号：

- 市场研究员：`analyst / demo123`
- 管理员：`admin / admin123`

市场研究员可查看市场资讯、资讯清单、我的收藏和市场动态日报；资讯管理、标签规则与系统管理仅对管理员显示，服务端接口同步校验权限。

停止：

```bash
./scripts/stop.sh
```

如果工作目录为纯 ASCII 路径，也可以直接运行：

```bash
docker compose up --build -d
```

`scripts/start.sh` 会先把构建上下文复制到 `/tmp` 的 ASCII 路径，规避 Docker Desktop 在中文/空格路径下的 Buildx 会话问题。

## 架构

```text
React + TypeScript + Vite
          │ REST
FastAPI App
  ├─ 本地账号与 HttpOnly Session
  ├─ 资讯 / 内部资讯 / 标签 / 日报 API
  ├─ 内部文件文本提取
  ├─ 标题与概述摘要
  └─ SQLite + FTS5
```

地图层使用开源 `world-atlas` 的 Natural Earth TopoJSON 国家边界，通过 `react-simple-maps` 渲染。国家按业务区域着色，支持：

- 真实国家轮廓，不使用手绘色块
- 国家悬停名称、所属区域和当前资讯数
- 六个业务区域颜色图例和国家范围说明
- 点击国家或区域进入资讯清单并应用区域条件

地图来源标识在页面中显示为 `Natural Earth · world-atlas · ISC`。

容器：

- `app`：FastAPI 同时托管构建后的 React 前端，暴露 `127.0.0.1:8080`。
- `runtime/`：挂载卷，保存 `app.db`、WAL 和后续备份。

## 数据存储

SQLite 数据库位置：

```text
runtime/app.db
```

首次启动自动执行建表并导入：

- 96 条虚构但结构完整的种子资讯（含 36 条近 48 小时多来源测试资讯）
- 5 个标签大类
- 24 个标签
- 2 个本地用户
- 日报示例

数据表覆盖：

- 用户与会话
- 用户资讯收藏
- 内部资讯文件、确认状态与标签
- 资讯、标签、资讯标签、下架审计
- 上游资讯接收批次
- 日报方案、日报快照、赞踩与评论
- 摘要模型接口配置

资讯全文检索使用 SQLite FTS5 `trigram`。中文查询短于 3 个字符或拆词后存在短词时，自动回退到结构化 `LIKE`，避免 trigram 对短中文词无结果。

## 内部资料摘要模型

管理员登录后，在“系统管理”中可以配置内部文件标题和概述的生成方式：

- BASE URL
- API Key
- 模型名称
- 超时

- `remote`：调用 OpenAI-compatible 模型生成标题和概述。
- `fallback`：从文档正文首段生成本地基础摘要。

模型只处理管理员上传的内部文件，不参与用户对话。API Key 只保存在服务端 SQLite，浏览器接口只返回掩码。

## 主要 API

```text
POST /api/auth/login
POST /api/auth/logout
GET  /api/auth/me

GET  /api/overview
GET  /api/analytics/news
GET  /api/news
GET  /api/news/facets
GET  /api/news/{id}
GET  /api/favorites
POST /api/news/{id}/favorite
DELETE /api/news/{id}/favorite
GET  /api/internal-documents
POST /api/internal-documents/upload
GET/PUT /api/internal-documents/{id}
POST /api/internal-documents/{id}/confirm
GET  /api/internal-documents/{id}/file
POST /api/news/bulk-unpublish

GET/POST/PUT/DELETE /api/tag-categories
GET/POST/PUT/DELETE /api/tags
GET  /api/tags/export/{categoryId}
POST /api/tags/import
GET  /api/tags/import-template

GET /api/daily/schemes
PUT /api/daily/schemes/{id}/prompt
PUT /api/daily/schemes/{id}/schedule
GET /api/daily/reports
POST /api/daily/reports/run
PUT  /api/daily/reports/{id}
POST /api/daily/reports/{id}/regenerate
POST /api/daily/reports/{id}/publish
PUT  /api/daily/reports/{id}/reaction
POST /api/daily/reports/{id}/comments

GET/PUT /api/admin/ai-settings
POST    /api/admin/ai-settings/test
GET     /api/admin/health
```

标签小类支持单独更新，并可按当前标签大类批量导入或导出。批量导入使用 UTF-8 CSV，按标签编码新增或更新；只要存在任一校验错误，整批标签都不会写入。

市场动态日报由管理员维护一段业务优先级 Prompt。定时任务与“立即编制日报”都会将近 48 小时资讯和该 Prompt 提交给远程 LLM，由 LLM 返回日报标题、摘要和各板块资讯编号，后端再校验编号并落库。每日本地只允许生成一份日报。当日已生成时，再次手工编制会提示并跳转到对应日报编辑页。编辑页的“重新生成”会按最新 Prompt 重新调用 LLM 并更新当前日报。

默认 Prompt 同时包含日报标题格式、150–300 字本期总结结构、三个板块的业务优先级、资讯选择数量、区域/企业/来源多样性和编号唯一性要求。管理员可以调整业务表达，但 BFF 仍会固定校验 JSON 结构、候选编号范围和跨板块重复。

日报候选量较大时采用两阶段 LLM 处理：首批按字符预算分块，每块只让 LLM 返回候选资讯编号；后端合并去重后，再让 LLM 输出最终标题、摘要和板块清单。默认单块输入上限为 22,000 字符，可通过 `DAILY_LLM_INPUT_CHARS` 调整；每块初筛数量和最终候选上限分别由 `DAILY_LLM_SHORTLIST_PER_CHUNK`、`DAILY_LLM_MAX_SHORTLIST` 控制。

## 验证

已实现并通过：

- React 生产构建与 TypeScript 检查
- SQLite 初始化、60 条种子资讯和 FTS 检索
- FastAPI 健康检查、登录和 HttpOnly Session
- 普通用户访问管理 API 返回 403
- 内部 DOCX/PDF 文本提取与摘要生成
- 内部资讯确认后全员检索
- 资讯管理支持查询和批量下架，不提供管理员手工导入入口
- 下架后详情接口 404、总览可见数减少
- 桌面与 390px 移动视口无页面级横向溢出

详细手工检查：

```bash
curl http://127.0.0.1:8080/api/health
docker compose ps
docker compose logs --tail=100 app
```

## 安全与边界

- 这是本地 Demo，不是生产部署。
- App 仅绑定 `127.0.0.1:8080`。
- 密码使用 PBKDF2 哈希，登录使用 HttpOnly Session Cookie。
- API Key 不返回前端明文，但生产环境仍应接入企业密钥管理。
- 首版不包含 crawler、D365 SSO、真实 SMTP、向量检索和自动标签模型。
- 日报发布是可观测的本地状态流转。

## 重置 Demo 数据

停服后备份或移走 `runtime/app.db`，再次启动会自动重新建库并导入种子数据。

```bash
./scripts/stop.sh
mv runtime/app.db runtime/app.db.backup
./scripts/start.sh
```
