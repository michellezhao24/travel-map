# 旅行地图

一个可以在 3D 手绘地球上记录旅行、整理照片、交换年度挚爱种草的网页地图。基于开源项目 `lan1177/travel-map`（MIT 许可，见 `LICENSE`）由小组分阶段接力迭代。

## 产品定位与接力必读

这个工具主打「本机维护 + 零服务器轻分享」。地图主人在自己电脑上记录旅行、点亮城市、传照片和标记年度挚爱；需要和同行朋友一起补照片、在照片上打钉吐槽时，点一下「保存地图」导出单个离线 `旅行地图.html` 发到群里即可，对方不需要装任何环境就能用浏览器打开操作；如果想和朋友互相种草去过的好地方，则通过「分享挚爱」复制一段轻文本交换彼此每年最爱的 3 个地点和简短理由，不把别人的大量普通足迹铺满自己的地球仪。

**给后续接力组员（及你的 AI 助手）的提醒**：
1. 请确认上一版的 Pull Request **已合入 `main`**，始终从最新 `main` 源码分支拉出个人分支开发（不要基于旧版，也不要修改导出的 `dist/travel-map.html`）。
2. 开始改代码前，**务必先让你的 AI 编程助手阅读根目录的 [`AGENTS.md`](AGENTS.md)（Claude Code 会自动读 [`CLAUDE.md`](CLAUDE.md)）**，以及 `docs/PROJECT_CONTEXT.md` 和最新一版迭代文档，确保后续改动不偏离项目初衷。

## 运行起来

需要先安装 Node.js（22.12 或更新的 LTS 版本）。

```bash
npm install      # 第一次运行时安装依赖（Windows 若 npm 被 system32 占位，用 npm.cmd）
npm run dev      # 启动本机地图
```

然后用浏览器打开 http://127.0.0.1:4175/ 。

- 地球参数编辑器：http://127.0.0.1:4175/?edit=1
- 插画摆放编辑器：http://127.0.0.1:4175/?edit=stickers
- 检查数据有没有写错：`npm run check`
- 导出可以单独发给别人的 HTML：`npm run build`，结果在 `dist/travel-map.html`

## 保存与使用方式

- **本机工作台（`npm run dev`）**：记录旅行、上传照片、标记年度挚爱、导入好友挚爱都会**实时自动写入本地项目文件**，关掉网页下次打开都在，不需要点「保存地图」。
- **单文件离线使用（`旅行地图.html`）**：点「保存地图」或 `npm run build` 导出的单个 HTML 可以直接发给零基础新用户，双击浏览器打开就能看地球、看回放、在已有地点补照片、调顺序、打钉留言。由于浏览器不能静默覆盖硬盘原文件，编辑后必须点右下角**「保存地图」**下载包含最新修改的新 HTML（覆盖旧文件或另存新文件转发均可；未保存关闭页面时浏览器会弹窗提醒）。
- **权限与隐私边界**：离线 HTML 中年度挚爱仅只读展示，不开放「记录旅行 / 修改挚爱 / 导入名片」；导出 HTML 时不会把你导入的第三方好友挚爱名片随文件二次转发给别人。

## 项目文档（`docs/`）

| 文档 | 内容 |
| --- | --- |
| [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md) | 给 AI 编程助手的强制阅读宪章与防跑偏红线 |
| [`docs/PROJECT_CONTEXT.md`](docs/PROJECT_CONTEXT.md) | 产品定位、角色与保存机制、架构与数据契约、关键取舍及历次迭代总览 |
| [`docs/ITERATION_2_DESIGN.md`](docs/ITERATION_2_DESIGN.md) | 二版迭代详细设计与数据协议（后续三、四版请依次新增 `ITERATION_3_DESIGN.md`、`ITERATION_4_DESIGN.md`） |
| [`docs/ITERATION_4_DESIGN.md`](docs/ITERATION_4_DESIGN.md) | 四版回忆筛选、统计与相册定位的设计及演示步骤 |
| [`docs/EXTRA_CITIES.md`](docs/EXTRA_CITIES.md) | 357 个城市级默认隐藏预设按国家/地区清单 |

## 数据放在哪

| 文件 | 内容 |
| --- | --- |
| `data/trips.json` | 每趟旅行：去了哪里、哪年几月 |
| `public/travel-journal/` | 每个地点的相册：照片、同行者、打钉留言、主人年度挚爱（`love`） |
| `data/destinations.json` | 地图上全部地点和贴纸（79 个常驻全球地标 + 357 个默认隐藏城市级预设 `tier:"extra"`） |
| `data/friends.json` | 好友名单（名字、头像、人设、颜色） |
| `data/friend-picks.json` | 导入的好友年度挚爱（内置 1 份虚拟示例好友「小满」用于开箱演示） |
| `data/site.json` | 页面标题和副标题（不要写入个人 `uid` / `owner`） |
| `globe-style.json` | 地球配色，也可以在 `?edit=1` 里调 |

## 历次迭代记录（相对于原作者的增量改动）

> **交接要求**：每位组员只在此处**增量补充**自己这一版的改动，**务必完整保留前序组员（V1、V2…）的记录，不要覆盖或删减**，方便评审看清整个小组的演进过程。

### V1（一版迭代，已完成）
| 文件 | 功能 |
| --- | --- |
| `trip-recorder.js/.css` | 右下角「记录旅行」：在网页里新增或删除旅行（只在本机运行时出现） |
| `journal-server.js` | 本机服务：保存旅行和相册的接口 |
| `memories.js/.css` | 「回忆」页面：我的旅行、好友旅行 |
| `friend-traces.js` | 地球上的好友足迹和「好友足迹」开关*（V2 已收敛为「年度挚爱」种草并移除该冗余文件，历史版本在 Git 记录中可查）* |
| `site-decor.js/.css` | 左上角标题、四角的背景装饰 |
| `sticker-outline.js` | 贴纸的白色描边 |
| `preview.js` 里的 `drawTerrain` 等 | 地貌配色（沙漠、山脉、冰川、浅海） |
| `data/ne_terrain.geojson` | 地貌区域数据，来自 Natural Earth（公有领域） |

### V2（二版迭代，已完成，详见 `docs/ITERATION_2_DESIGN.md`）
| 文件 | 功能 |
| --- | --- |
| `trip-recorder.js/.css` & `journal-server.js` | 「记录旅行」内嵌单框切站传照片（后端 `stage → 上传 → commit` 避开刷新中断，支持失败重试与 HEIC 拦截） |
| `data/destinations.json` & `places.js` & `stickers.js` | 扩充 357 个城市级默认隐藏预设（107 个国家和地区，支持中文/国家名/拼音搜索；点亮即显现，删除自动收起；无专属贴纸城市用紧凑小图钉），升级 `check-data.mjs` 校验 |
| `travel-gallery.js/.css` & `journal-ui.js` | 相册气泡新增「年度挚爱」爱心按钮（本机主人可改、离线 HTML 只读；每年限 3 站，满额支持一键原子替换，选填 ≤50 字理由）；手动浏览时照片右下角新增非全屏放大查看按钮 |
| `favorites-shared.js` & `favorites-card.js/.css` | 右下角「♥ 分享挚爱」纯文本导入/导出（v1 可读文本协议、识别码本地生成不入库、重名新建/合并二选一、未识别行提醒、三端共享校验） |
| `map-hud.js` & `home.js` & `memories.js` | 左上角头像保留悬停并支持点击固定展开，按年份展示年度挚爱；点击地点飞到地球瞬时高亮（已有常驻贴纸不重画重叠，点空白或 Esc 恢复隐藏）；主地球下线虚拟好友虚线，「回忆」面板双标签同步呈现「我的年度挚爱」与「好友挚爱」；修正边缘地点停靠偏心问题；右下角新增保存提示 |

### V3（三版迭代，已完成，详见 `docs/ITERATION_3_DESIGN.md`）
| 文件 | 功能 |
| --- | --- |
| `continents.js`（新增） | 只按 `coords` 判定大洲归属（不建 120 国映射表），`continentStats` 给出每洲「趟数 / 地点数 / 国家地区数 / 照片数」四项口径 |
| `map-hud.js` & `home.css` | 右上角手绘地球按钮（画 36px、热区 44px）+ 折页：默认只列去过的大洲，「全部」常驻第一行，没去过的收在「+ 显示没去过的」里并以「—」显示、不可点；筛选生效时按钮底部压一道淡黄荧光笔并置 `aria-pressed` |
| `home.js` | 新增第四个独立状态 `continentFilter`：选中大洲后，其他大洲的贴纸与地点标签在 320ms 内淡到 25%（canvas 逐帧插值，`prefers-reduced-motion` 直接落位）；`overview()` 负责恢复 |
| `home.js` 的 `flyTo` | 修跨太平洋绕整圈：动画帧内展开经度（东京→旧金山实测经度总行程 456° → 98°，单帧最大跳变 358.9° → 1.1°；不跨洋航线不变） |
| `scripts/check-data.mjs` | 每个地点必须判定出大洲，并新增 22 个边界探针（伊斯坦布尔、安塔利亚、马耳他、突尼斯、特拉维夫、帕劳、夏威夷、复活节岛…） |

### V4（四版迭代，已完成，详见 [设计说明](docs/ITERATION_4_DESIGN.md)）

V4 把 V3 的大洲视角接到旅行回忆。打开「回忆 → 我的旅行」即可搜索或筛选行程，点卡片上的站点名可直接打开当次到访的相册。本机版和导出的离线地图都支持这些浏览功能。

| 文件 | 功能 |
| --- | --- |
| `memories.js/.css` | 「回忆 → 我的旅行」增加年份、大洲组合筛选，支持一键清除和无结果提示 |
| `continents.js` & `memories.js` | 四项统计随筛选刷新，地点和国家地区去重，照片按命中的站点计数 |
| `map-hud.js` & `home.css` & `preview.js` | 大洲折页新增「看本洲回忆」入口，直接打开对应的大洲筛选结果 |
| `places.js` & `memories.js` & `trip-recorder.js` | 「我的旅行」顶部新增「搜索旅行」，支持地点名、国家和地区名、已有拼音别名，复用「记录旅行」的关键词规则 |
| `home.js` & `memories.js/.css` | 点旅行卡片中的站点打开当次到访相册，支持同月多趟和同一地点重复到访 |

## 一起改的方式（接力 Checklist）

1. 拉取最新主分支：`git checkout main && git pull`
2. 为自己的改动开一个分支：`git checkout -b 你的名字/要做的功能`
3. 先读 `AGENTS.md`、`docs/PROJECT_CONTEXT.md` 和上一版 `docs/ITERATION_*.md`
4. 改完后跑通校验与构建：`npm run check && npm run build`
5. 新建 `docs/ITERATION_<N>_DESIGN.md` 并更新 `docs/PROJECT_CONTEXT.md` 和本 `README.md`
6. 提交并推送：`git add . && git commit -m "说明改了什么"` → `git push -u origin 你的分支名`
7. 在 GitHub 上开 Pull Request，大家看过合并到 `main` 后再交棒给下一位组员

尽量不要几个人同时改同一个文件的同一块；动到 `data/` 里的数据之前先在群里说一声。

## 照片

相册里的示例照片来自维基共享资源，作者和授权见 `照片来源.md`。分享或导出地图时请保留这份署名。
往仓库里加自己的真实照片前想清楚：仓库里所有人都能看到。
