# 旅行地图（travel-map）项目上下文与团队协作文档

> 本文档面向**后续迭代的小组成员**与**AI 编程助手（Agent）**，沉淀产品定位、设计理念、架构契约和历次迭代记录，同时也便于课程最终答辩/演示时快速梳理产品价值与演进逻辑。

---

## 1. 产品定位与核心使用场景

本项目基于 MIT 开源项目 [lan1177/travel-map](https://github.com/lan1177/travel-map) 持续迭代，由小组同学分阶段在 GitHub 上接力开发。

### 一句话产品定位
> **以「个人电脑本地工作台」为主阵地沉淀自己的全球旅行手账，以「单文件 HTML」和「轻量纯文本挚爱名片」作为两种零服务器的对外分享与轻互动载体。**

### 三类真实使用场景与角色边界
1. **地图主人（本机 `npm run dev` 工作台）**：
   - 记录新旅行、点亮城市、上传整理照片、标记自己的「年度挚爱」、导出/导入好友的挚爱名片。
   - **为什么离线 HTML 不支持「记录旅行 / 修改挚爱 / 导入名片」？**  
     这是刻意保持的权限与产品边界：离线 HTML 发到微信群后是给同行者翻阅与轻共创的，如果别人能在离线文件里新增自己的旅行或修改主人的年度挚爱，再传回群里就会出现“这究竟是谁的地图/谁的挚爱”的归属混乱。把“行程与挚爱主权”留在本机主人端，把“补图与评论”留给离线传阅，零后端架构下逻辑完全自洽。
2. **同行朋友/情侣（收到导出的单文件 `旅行地图.html`）**：
   - 浏览器直接离线打开，看 3D 地球与 UFO 回放；
   - 围绕主人已建好的旅行站点做轻量共创：补传自己拍的照片、调整排序、补充同行人、在照片任意位置打钉写吐槽留言，点「保存地图」生成新 HTML 传回群里。
3. **跨地图好友种草（微信复制粘贴「年度挚爱」纯文本名片）**：
   - 承接并落地下述第一版探索的**「好友地图种草 / 看看朋友们都去了哪」**方向；
   - 自己的地图只保存自己的旅行照片，不塞入别人大量无照片的普通足迹；而是通过极轻量的纯文本交换「每年最多 3 个最爱地点 + ≤50 字走心理由」，零文件传输阻力即可完成真实好友间的高密度种草。

---

## 2. 源码目录 vs 导出单文件 `旅行地图.html`

> **本地仓库是“源码工厂”，导出的 `旅行地图.html` 是“成品纪念品”。** 团队接力迭代只修改并提交仓库源码，不把导出的 `旅行地图.html` 推入 Git 仓库。

| 路径 | 职责说明 |
| :--- | :--- |
| 根目录 `*.js` / `*.css` / `index.html` | 全部前端交互逻辑与手绘风界面（3D 地球、UFO 回放、相册气泡、编辑器、记录旅行、回忆面板、好友足迹、年度挚爱名片等） |
| `journal-server.js` | Vite 本机开发插件，提供 `/api/trips`、`/api/travel-journal/*`、`/api/friend-picks` 等原子读写接口 |
| `portable-build.js` / `portable-map.js` | 单文件 HTML 打包（将 JS/CSS/数据/Base64 图片/相册内联进 `<script id="travel-state">`）与离线二次保存 |
| `data/destinations.json` | 地点目录：原版 79 个常驻全球地标 + 二版扩展的 ~200 个城市级默认隐藏预设（`tier: "extra"`） |
| `data/trips.json` | 主人的旅行记录（年份、月份、地点 ID 顺序） |
| `data/friends.json` / `data/friend-trips.json` | 第一版引入的好友名单与虚拟示例行程 |
| `data/friend-picks.json` | 二版新增的导入好友「年度挚爱」数据（仓库默认提交空数组 `[]`，避免泄露个人好友数据） |
| `public/wishes/*.webp` | 原作者（`lan1177`）预绘制的 82 张手绘版画贴纸（约 1.21 MB，均 14.8 KB/张）；无贴纸地点自动兜底 `public/place-mark.svg` |
| `public/avatars/*.webp` | 好友手绘头像；无头像好友由前端统一生成彩色尾字占位 |
| `public/travel-journal/` | `index.json`（各站人物/照片/打钉留言/主人年度挚爱 `love`）及 WebP 照片与预览图 |

---

## 3. 工程契约与团队协作规范

1. **分支与 PR 流程**：从 `main` 拉新 → `git checkout -b 你的名字/功能名` → 改完运行 `npm run check`（Windows 若遇 system32 `npm` 占位冲突，使用 `npm.cmd run check`）及 `npm run build` → 推送分支提 PR。
2. **隐私与接力安全底线**：
   - `data/.pending-trip.json` 为本机暂存文件，已加入 `.gitignore`，严禁提交；
   - 地图主人的 `uid`（名片唯一短 ID）与默认昵称存在浏览器 `localStorage`，**不写入仓库 `site.json`**，防止下一位组员 clone 后继承同一 ID 导致撞车；
   - `data/friend-picks.json` 在仓库中保持空数组 `[]`。
3. **数据校验契约（`scripts/check-data.mjs`）**：
   - `destinations.json` 每项须具备：小写连字符 ASCII `id`、非空 `name` / `region`、有效经纬度 `[lon, lat]`、数组 `items`（可空），扩展预设带 `"tier": "extra"`；若扩展城市距离任一常驻预设过近（< 0.35°）输出警告但不阻断。
   - 同步校验 `trips.json`、`friends.json`、`friend-trips.json`、`friend-picks.json` 以及相册中每年年度挚爱不超过 3 个的硬约束。

---

## 4. 历次迭代演进（答辩/交接脉络）

### Iteration 1（第一版，已合入 `main`）
- **核心贡献**：让项目脱离 Codex 命令行即可在网页端录入旅行，并开启「好友地图种草」方向与地貌视觉升级。
- **主要模块**：`trip-recorder.js/.css`、`memories.js/.css`、`friend-traces.js`、`site-decor.js/.css`、`sticker-outline.js`、Natural Earth 地貌配色及 6 趟示例旅行。

### Iteration 2（第二版，分支 `pyq/iter2-photos-cities-favorites`）
- **核心贡献**：补齐真实可用的录入闭环（内嵌传图 + 扩充 ~200 城市预设），并用克制的「年度挚爱 + 轻量纯文本名片」把单机好友种草真正跑通。
- **三个独立 Commit**（详见 [ITERATION_2_DESIGN.md](ITERATION_2_DESIGN.md)）：
  1. 「记录旅行」内嵌单框切站照片上传（后端 `stage → upload → commit` 避免 Vite 刷新打断上传）
  2. 扩充 ~200 个城市级默认隐藏预设（`tier: "extra"` + 拼音搜索 + `check-data.mjs` 校验升级）
  3. 「年度挚爱」系统（气泡爱心、每年 ≤3 个且支持原子一键替换、≤50 字理由）+ 纯文本名片导入导出 + 左上角点击固定展开卡片 & 地球仪瞬时高亮联动

### 留给下一位组员的清晰扩展接口
- **美术扩展**：如需为高频 `extra` 城市补充手绘贴纸，参照 `.agents/skills/travel-map/references/sticker-prompts.md` 生成透明白边 WebP 放入 `public/wishes/` 并在对应 `destinations.json` 条目填入 `items` 即可自动生效。
- **EXIF 辅助归站 / AI 增强**：Commit 1 已打通暂存上传管线，后续可平滑在前置阶段加入客户端 EXIF GPS 自动推荐站点或 VLM 照片图注生成。
- **云端同步**：若后续版本升级为线上部署，仅需将 `journal-server.js` 中的 REST 接口对接至后端存储，前端数据结构与共享校验器（`favorites-shared.js`）均可直接复用。
