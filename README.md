# 档案编目台

档案部门编目历史文献，核对全宗与案卷编号后保存可重新打开。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 全宗记录 | `fonds` | 全宗记录 | 全宗编号、全宗名称、起止年份 |
| 案卷系列 | `series` | 案卷系列 | 系列编号、系列名称、所属全宗 |
| 文件清册 | `fileinv` | 文件清册 | 清册编号、清册名称、所属系列 |
| 档案条目 | `item` | 档案条目 | 条目编号、档案标题、形成日期 |
| 保护记录 | `conservation` | 保护记录 | 保护编号、档案状况、修复措施 |
| 数字化批次 | `digitize` | 数字化批次 | 批次编号、扫描数量、完成日期 |
| 检索工具 | `findingaid` | 检索工具 | 工具名称、覆盖范围、编制日期 |
| 规范记录 | `authority` | 规范记录 | 规范名称、规范类型、创建日期 |
| 移交登记 | `accession` | 移交登记 | 移交编号、移交单位、移交日期 |
| 解密审查 | `declassify` | 解密审查 | 审查编号、原密级、审查结论 |
| 保管期限 | `retention` | 保管期限 | 期限编号、档案类别、保管年限 |
| 调档记录 | `transfer` | 调档记录 | 调档编号、调档原因、调出位置 |
| 阅览申请 | `readingroom` | 阅览申请 | 申请编号、申请人、查阅范围 |
| 复制登记 | `reproduction` | 复制登记 | 复制编号、复制类型、复制数量 |
| 状况评估 | `condition` | 状况评估 | 评估编号、评估结论、评估日期 |
| 库房位置 | `storage` | 库房位置 | 库房编号、架位编号、存放数量 |
| 防灾预案 | `disaster` | 防灾预案 | 预案编号、灾害类型、更新日期 |
| 年度统计 | `statistics` | 年度统计 | 统计年份、统计项目、统计人员 |

## 档案简报（独立页面）

除共享工作台外，`frontend/desk.html` 是**档案简报编辑台**（同时内嵌解密审查工作台），
`frontend/bulletin.html` 是面向公众的**公开简报页**；两者都在 Vite 多页构建入口中
（见 `vite.config.ts` 的 `rollupOptions.input`），dev 与生产构建均可直接访问：

- 编辑台：`http://127.0.0.1:5173/desk.html`
- 公开页：`http://127.0.0.1:5173/bulletin.html?app=<公开申请编号>`（如 `?app=PUB-A-01`）

核心边界与流程规则（实现位于 `frontend/src/bulletin/`，净化渲染器为 `frontend/bulletin.js`）：

1. **正文与复核备注分离**：每个目录版本（如原版 `A-01`、新版 `B-02`）分别保存
   `bodyHtml`（公开正文，仅允许 `p/strong/b/em/br/ul/ol/li/blockquote/h3/h4` 等常规格式）
   与 `notes`（编目复核备注，内审字段）。`renderBulletin` 还会整段剔除脚本、表单等危险子树
   及带 `data-internal` / `data-role="review-notes"` / 备注语义 class 的内部节点。
2. **公开出口唯一**：公开页只调用 `bulletinStore.resolvePublicView()`；`released` 结果是
   不含任何备注字段的白名单 DTO。审批未签发、决定改到再次审读、申请已撤回或编号不存在时，
   公开页只显示边界提示，不渲染正文。
3. **版本与审批边界**：公开申请绑定具体版本；`approved` 审批会锁定该版正文快照，
   旧申请重开公开页只凭这份有效原审批展示对应版本（A-01 审批生效后不会被 B-02 覆盖）；
   `rereview` 时申请仍可查询但暂不释放；撤回申请后即使曾批准，公开区也立即停止展示。
   受理与签发均幂等，从旧申请重开不会新建申请或重复受理。
4. **解密审查回执**：版本送审生成按版本快照目录与实际备注的档案审读回执（`SHD-<版本号>`），
   审查台可分别核对两版并执行审查办结；按原编号（版本号 / 回执号 / 申请号）可检索到
   含完整时间线的已办结过程。回执同时镜像为共享工作台 `declassify` 模块记录
   （`src/bulletin/declassify-bridge.ts`，写入 `archive-catalog:entries`，仅内部可见）。
5. **持久化与场景**：简报数据键为 `archive-bulletin:state:v1`，首次打开播种标准
   A-01/B-02 场景（`src/bulletin/seed.ts`）；编辑台提供「重置 A-01/B-02 场景」。
   浏览器控制台可用 `window.ArchiveBulletin` 调用同一套动作与 `resolvePublicView`。
   领域规则单测见 `frontend/tests/bulletin.test.ts`（`npm test`）。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `archive-catalog:entries` 这一项，或调用 `resetModule(模块)`。
