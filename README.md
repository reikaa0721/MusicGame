# 星潮回路 · STARWAVE CIRCUIT

《星潮回路》是一款以手机横屏为主的原创四轨节奏游戏。第七环轨城失联后，四位操作员循着残留的旋律寻找归航坐标。

[打开 Vercel 正式站](https://starwave-circuit.vercel.app) · [GitHub 源码](https://github.com/reikaa0721/MusicGame)

## 开始游玩

轻触「进入回路」后，主界面开始循环播放原创主题曲《Harbour Lights》。进入曲库、谱面工坊或校准界面时主题曲会淡出。设置中可独立控制主界面音乐、菜单音效、演奏音乐和打击音量，调至 0 即可静音。

手机横屏打开，进入「开始演奏」。13 首完整曲目各有三个难度，共 39 张谱面。选曲时点「试听」可播放 14 秒代表段落，点「离线」可提前下载。先体验旋律向客席曲《ELEVATE》、钢琴碎拍《i++》或琴鼓合奏《LED》。

在 iPhone 的判定线附近向左或向右短划即可完成 Flick。想隐藏 Safari 工具栏，可从分享菜单选择「添加到主屏幕」，再从图标启动。设置中可以抬高判定线、调整打击音量，并为扬声器、有线耳机和蓝牙分别校准输入偏移。

| 操作 | 触屏 | 键盘 |
| --- | --- | --- |
| Tap | 音符到达判定线时点击轨道 | D、F、J、K |
| Hold | 按到尾端通过判定线 | 持续按键 |
| Slide | 按住并划向尾端轨道 | 按住起始键，轻按目标键 |
| Flick | 在轨道内向左或向右短划 | Shift 加对应轨道键 |
| 暂停 | 点击舞台左上角 | Escape |

逐曲成绩、四档画质对照与 iPhone 验证范围见 [六轮更新报告](docs/six-rounds.md)。

## 游戏截图

[移动端横屏主界面](docs/screenshots/polished/home.webp) · [选曲](docs/screenshots/polished/library.webp) · [演奏](docs/screenshots/polished/game.webp) · [结算](docs/screenshots/polished/result.webp) · [紧凑视口试听](docs/screenshots/polished/guest.webp) · [角色档案](docs/screenshots/operator-desktop.webp)

![角色主界面](docs/screenshots/polished/home.webp)

![ELEVATE 横屏试听](docs/screenshots/polished/guest.webp)

![RED SHIFT 演奏实景](docs/screenshots/polished/game.webp)

## 曲库

每首曲目可选 NORMAL、HARD 和 EXPERT。前十首为程序化原创曲，后三首为授权客席录音。

| 曲目 | 曲风 | BPM | 时长 |
| --- | --- | ---: | ---: |
| VIOLET SIGNAL · 紫罗兰讯号 | Artcore | 168 | 1:31 |
| AFTERGLOW · 海平线残光 | Future Bass | 144 | 1:46 |
| RED SHIFT · 赤移协议 | J-Core | 182 | 1:24 |
| NOCTURNE · 潮汐夜曲 | Piano | 102 | 2:30 |
| APHELION · 远日点 | Trance | 150 | 1:42 |
| UNDERTOW · 逆潮 | Drum & Bass | 174 | 1:28 |
| IGNITION · 脉冲点火 | Hardcore | 190 | 1:20 |
| GLASS ORBIT · 玻璃轨道 | Electronic | 128 | 2:00 |
| POLARIS · 北极星来信 | Artcore | 160 | 1:36 |
| RETURN VECTOR · 归航矢量 | Future Bass | 152 | 1:41 |
| ELEVATE · Fupi | Melodic Electronic | 174 | 2:41 |
| i++ · Gichco | Glitch Drum & Bass | 160 | 3:48 |
| LED · ClaytonMM | Piano Groove | 120 | 1:32 |

## 开发

需要 Node.js 24 和 npm。游客演奏可以直接运行。账号、云存档、排行榜和管理员发布使用 PostgreSQL。

```sh
npm ci
npm run dev
```

启用云端功能时，将 .env.example 复制为 .env.local，填入可访问的 PostgreSQL 连接地址，执行 `npm run migrate` 并重启开发服务器。开发地址为 http://localhost:3000。Web Audio 需要通过用户交互启动。

## 架构

Next.js App Router 提供游戏客户端和 Node.js Serverless API。React 负责界面和导航，Canvas 负责实时描绘舞台。Web Audio 的 `AudioContext.currentTime` 提供音乐时钟。客户端判定与服务端重放共享同一个 TypeScript 判定器。

PostgreSQL 保存账号、会话、云端成绩、经验、成就和正式谱面。赛前凭证绑定用户与谱面快照，提交时服务器校验输入序列、重算成绩，并在事务内记录凭证消费与积分。请求节流同样由数据库维护。自动化输入仍可能伪造，排行榜采用基础防作弊策略。

配置私有 Vercel Blob 后，正式谱面还会按内容版本写入对象存储。发布和比赛快照由 PostgreSQL 维护。内置音频与场景随部署分发。Service Worker 保存应用资源，选曲界面的离线键下载相应音频。已取得服务器赛前凭证的演奏在网络中断时可排队同步。登录后下载一首歌可为当前难度预留一次离线可同步演奏。其余离线演奏计入本地纪录。

## 云端配置

部署从本公开仓库的固定提交构建。GitHub Login Connection 可用时，也可在 Vercel 绑定本仓库的 `main` 分支。

生产可配置具有免费额度的 PostgreSQL，将连接字符串放入加密环境变量 `DATABASE_URL`，并运行 `npm run migrate`。在未连接独立实例时，受控的低流量方案使用 `STARWAVE_BLOB_DATABASE=1`，由 PGlite 在每个函数实例中运行 PostgreSQL，并把压缩逻辑快照写入私有 Blob。Blob ETag 条件更新和冲突重试约束并发提交，函数实例丢失后可从快照恢复。快照有 2 MiB 压缩上限，适合小规模使用。配置了 `DATABASE_URL` 时优先使用独立实例。若使用管理员发布，在 Vercel 同时配置 `STARWAVE_ADMIN_EMAIL` 与至少 32 个随机字符的 `STARWAVE_ADMIN_SETUP_KEY`。用该邮箱创建账号并登录后，从个人档案的「管理员授权」输入配置密钥。使用独立数据库时，也可以经维护操作授予管理员权限。需要谱面归档时将私有 Blob 连接至项目，并配置 `BLOB_READ_WRITE_TOKEN`。

详细组件和数据提交路径见 [技术架构](docs/architecture.md)。谱面 JSON 与编辑操作见 [谱面工坊](docs/chart.md)。

## 测试

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run start
# 在另一个终端运行
npm run e2e
```

Playwright 默认检查 http://127.0.0.1:3000，可用 `BASE_URL` 改用指定构建。设置 `TEST_DATABASE_URL` 指向隔离测试库后执行 API 集成测试。设置 `RUN_OFFLINE_SYNC=1` 可运行约 90 秒的断网整曲与联网补传验证。Linux WebKit 需要先执行 `npx playwright install --with-deps webkit`，然后设置 `RUN_WEBKIT=1`。测试会创建并移除专用测试账号，并为服务器时限用例修改该账号赛前凭证的时间。

`npm run soak` 在实际浏览器中逐首运行整曲回归。可通过 `SOAK_FROM` 和 `SOAK_TO` 限定从零开始的半开用例区间，`SOAK_OUTPUT` 指定逐行 JSON 日志。

实测结果、复现范围、性能数字和开发耗时见 [测试与交付记录](docs/testing.md)。

## 素材

十首原创曲均为 64 小节。三首客席录音的发布页、许可和署名见素材清单。新增封面依据各曲频谱绘制。[原创合成器](scripts/compose.py) · [音乐授权与美术来源](docs/assets.md)
