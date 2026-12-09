# 旅行地图

一个可以在地球上记录旅行、加照片、看好友足迹的网页地图。基于开源项目 travel-map（MIT 许可，见 LICENSE）修改。

## 运行起来

需要先安装 Node.js（22.12 或更新的 LTS 版本）。

```bash
npm install      # 第一次运行时安装依赖
npm run dev      # 启动本机地图
```

然后用浏览器打开 http://127.0.0.1:4175/ 。

- 地球参数编辑器：http://127.0.0.1:4175/?edit=1
- 插画摆放编辑器：http://127.0.0.1:4175/?edit=stickers
- 检查数据有没有写错：`npm run check`
- 导出一个可以单独发给别人的 HTML：`npm run build`，结果在 `dist/travel-map.html`

## 数据放在哪

| 文件 | 内容 |
| --- | --- |
| `data/trips.json` | 每趟旅行：去了哪里、哪年几月 |
| `public/travel-journal/` | 每个地点的相册：照片、同行者、留言 |
| `data/destinations.json` | 地图上全部地点和贴纸（79 个常驻全球地标 + 350+ 默认隐藏城市级预设 `tier:"extra"`） |
| `data/friends.json` | 好友名单（名字、头像、人设、足迹颜色） |
| `data/friend-trips.json` | 好友自己的旅行（目前是虚拟示例） |
| `data/friend-picks.json` | 导入的好友年度挚爱名片（仓库默认空数组 `[]`） |
| `data/site.json` | 页面标题和副标题 |
| `globe-style.json` | 地球配色，也可以在 ?edit=1 里调 |

## 我们加的功能

### 一版迭代
| 文件 | 功能 |
| --- | --- |
| `trip-recorder.js/.css` | 右下角「记录旅行」：在网页里新增或删除旅行（只在本机运行时出现） |
| `journal-server.js` | 本机服务：保存旅行和相册的接口 |
| `memories.js/.css` | 「回忆」页面：我的旅行、好友旅行 |
| `friend-traces.js` | 地球上的好友足迹和「好友足迹」开关 |
| `site-decor.js/.css` | 左上角标题、四角的背景装饰 |
| `sticker-outline.js` | 贴纸的白色描边 |
| `preview.js` 里的 `drawTerrain` 等 | 地貌配色（沙漠、山脉、冰川、浅海） |
| `data/ne_terrain.geojson` | 地貌区域数据，来自 Natural Earth（公有领域） |

### 二版迭代（详情见 `docs/PROJECT_CONTEXT.md` 与 `docs/ITERATION_2_DESIGN.md`）
| 文件 | 功能 |
| --- | --- |
| `trip-recorder.js/.css` & `journal-server.js` | 「记录旅行」支持精确到**日（选填）**，内嵌单框切站传照片（后端 `stage → 上传 → commit` 避开写文件刷新中断，支持失败重试与 HEIC 拦截） |
| `data/destinations.json` & `places.js` | 扩充 350+ 城市级默认隐藏预设（覆盖中国地级市及全球主流国家首都/热门城，支持中文/国家名/拼音搜索；点亮即显现，删除自动收起），升级 `check-data.mjs` 校验 |
| `travel-gallery.js/.css` & `journal-ui.js` | 相册气泡新增「年度挚爱」爱心按钮（本机主人可改、离线 HTML 只读；每年限 3 站，满额支持一键原子替换，选填 ≤50 字理由）；单独浏览时照片右下角新增非全屏放大查看按钮 |
| `favorites-shared.js` & `favorites-card.js/.css` | 右下角「分享挚爱」纯文本导入/导出（v1 可读文本协议、识别码本地生成不入库、重名新建/合并二选一、三端共享安全校验） |
| `map-hud.js` & `home.js` | 左上角头像保留悬停并支持点击固定展开，按年份展示年度挚爱；点击具体地点平滑飞到地球并瞬时高亮显示，点空白或 Esc 恢复隐藏；修正边缘地点停靠导致地球偏离中央的问题；右下角新增本机/离线保存提示 |

## 一起改的方式

1. 拉取最新代码：`git pull`
2. 为自己的改动开一个分支：`git checkout -b 你的名字/要做的功能`
3. 改完先跑 `npm run check`，再提交：`git add . && git commit -m "说明改了什么"`
4. 推上去：`git push -u origin 你的分支名`，然后在 GitHub 上开一个 Pull Request，大家看过再合并

尽量不要几个人同时改同一个文件的同一块；动到 `data/` 里的数据之前先在群里说一声。

## 照片

相册里的示例照片来自维基共享资源，作者和授权见 `照片来源.md`。分享或导出地图时请保留这份署名。
往仓库里加自己的真实照片前想清楚：仓库里所有人都能看到。
