# 测试与交付记录

## 实施记录

| UTC | 开发或验证 |
| --- | --- |
| 15:32–15:46 | 建立 Next.js 应用、四轨时钟和判定，生成 10 首完整原创合成曲、4 位操作员和曲目封面，接入谱面编辑、游客游玩与 PostgreSQL API。 |
| 15:46–16:14 | 第一轮稳定性迭代。修复迁移保留字与预渲染交互时机，加入成绩幂等、数据库验证和离线凭证。Vercel 无 GitHub Login Connection，因此正式部署改用 GitHub 固定提交归档。修复私有 Blob 冷恢复期间的流读取，完成生产帐号整曲测试。 |
| 16:11–16:35 | 第二轮视觉与交互迭代。分离角色立绘和四个场景，重做舞台对比与动效，调整 CPU 预算、凹口安全区、输出设备校准和事件记录。新增谱面版本排行榜与分音符触控验证。 |
| 16:05 起 | 逐曲、逐难度全长回归，与浏览器兼容性、生产验证和故障修复并行。 |

## 覆盖

| 场景 | 方法和结果 |
| --- | --- |
| 工程 | TypeScript 类型检查、生产构建、8 个引擎单元测试。 |
| 音频、判定和谱面 | Web Audio 时钟的暂停及精确恢复、偏移校准、三十份谱面、60/120 调度模型、复合音符、掉帧和服务端重放。 |
| PostgreSQL | 使用真实本地 PostgreSQL 完成迁移、注册、登录、登出、改名、记录和成就持久化、管理员权限、谱面版本、成绩并发提交幂等和帐号删除。API 测试中的凭证超时夹具由测试库写入，线上整曲测试使用真实流逝时间。 |
| 生产服务 | Vercel 上使用移动端浏览器，完整播放《IGNITION》后上传真实结算，在退出并重新登录后查到同一条云存档。验证全球榜读取，删除临时测试账号。 |
| 离线 | Service Worker 安装与下载，断网重新载入并游玩；已预留凭证的整首《IGNITION》断网播放完成后重新联网，服务端校验并写入云存档。 |
| 实际浏览器交互 | 桌面主要界面全部访问。Chromium 的真实四指事件、长按、滑键及划键测试，在 Web Audio 时钟上获得判定。 |
| 移动布局 | iPhone 844×390、Android 915×412、iPad 1080×810，以及 667×375、820×410、960×432。验证横竖屏、可见交互区域和不发生页面级溢出。使用 CDP 模拟左右各 47 px、底部 22 px 的 Safe Area。 |
| 浏览器引擎 | Chromium 156 通过桌面与各移动视口测试。GitHub Actions 的 Linux WebKit 引擎覆盖 iPhone 视口、离线 Service Worker、实际 MP3 解码和暂停恢复。 |
| 静态资源 | 10 首生产 MP3 均返回 HTTP 200 与 `audio/mpeg`。FFprobe 验证 32 kHz 双声道，约 80 kbps。 |

## 证据来源

- [GitHub Actions](https://github.com/reikaa0721/MusicGame/actions)
- [浏览器用例](../tests/browser)
- [引擎测试](../tests/engine.test.ts)
- [全长回归脚本](../scripts/soak.ts)
- [技术架构](architecture.md)
- [素材许可](assets.md)

## 整曲回归与实际耗时

开发、迭代和验证从 15:33 持续到 17:18 UTC，实际连续工作窗口为 **105 分钟**。并行验证的耗时没有重复累加。

一趟顺序回归完整播放 40 场，累计音频时间 **68.1 分钟**。其中 30 场覆盖全曲库的三档难度，10 场在横屏手机模拟视口复跑 EXPERT。测试脚本在真正的浏览器与 Web Audio 时钟上派发键盘事件。四指、长按、滑键及划键另用实际触控事件验证。

| 组别 | 完整通过 | 采样 FPS 中位数 | 最低自动演奏得分 |
| --- | ---: | ---: | ---: |
| 桌面全曲库 | 30/30 | 59 | 988,056 |
| 移动横屏 EXPERT | 10/10 | 59.5 | 991,944 |

Piano 和 Drum & Bass 的节奏细化后，另外复跑两曲的三档难度及移动横屏 EXPERT，共 8 场。上表对这两首曲目使用更新后的实测值。运行记录逐项保留实际解码时长、裁判数、输入验收分、帧率及最大帧间隔。[全量整曲日志](evidence/library-run.ndjson) · [Piano 更新后](evidence/piano-refinement.ndjson) · [Drum & Bass 更新后](evidence/dnb-refinement.ndjson) · [Piano 移动复测](evidence/piano-mobile-final.ndjson) · [Drum & Bass 移动复测](evidence/dnb-mobile-final.ndjson)

正式站另以临时账号完整演奏《IGNITION》EXPERT，真实时钟输入经服务端重放，得分 997,917，进入全球榜。确认后删除账号及临时榜单纪录。[生产排行榜测试](evidence/ranked-play-vercel.json)

生产发布使用 GitHub 固定提交 `7cc35d4`，Vercel 返回 READY 并映射正式域名。后续仓库提交包含测试归档及长时测试脚本的退出状态处理。[部署核验](evidence/deployment.json) · [GitHub Actions 成功记录](https://github.com/reikaa0721/MusicGame/actions/runs/48595770760)

## 已知边界

- 移动测试使用 Chromium 与 Linux WebKit 自动化以及设备视口模拟。没有 iPhone、Android 或平板真机，未测量实体 120 Hz 触控延迟及蓝牙设备的物理链路延迟。
- 并发受限或首次冷启动时，Blob 持久化模式的响应长于热实例。快照面向低流量，上限为压缩后 2 MiB。也支持将独立 PostgreSQL 连接到同一套 API。
- 服务端可约束上传、重算成绩并拒绝重复记账。能够制造完整可信输入节奏的自动化仍有可能入榜。
- 曲库管理界面编辑随项目发布的曲目。新增音频资产需通过源码和部署管线上线。工坊可导入及导出 JSON 谱面。
- 浏览器切后台时会暂停。正在按住的长音会按释放处理，恢复从暂停时的音频偏移继续。

## 生产性能数据

在正式站上使用 Debian Chromium 156 的 Pixel 7 视口（915×412）进行脚本采样。CDP 网络限制为 160 ms RTT、1.5 Mbit/s 下载与 0.75 Mbit/s 上传。

| 指标 | 实测 |
| --- | ---: |
| DOMContentLoaded | 704 ms |
| 从启动手势到可游玩，弱网冷资源 | 6.049 秒 |
| 采样资源传输总量 | 1,346,600 字节 |
| Violet Signal 的 MP3 实体 | 915,164 字节 |
| 常规采样 | 60 FPS，P95 帧间隔 16.8 ms |
| 四倍 CPU 降速，高画质 | 46 FPS，P95 帧间隔 33.4 ms |
| 指定 60 Hz 的回调模拟 | 实录 60 Hz，Perfect |
| 指定 120 Hz 的回调模拟 | 实录 120 Hz，Perfect |
| 350 ms 主线程阻塞 | 音频时钟推进 348 ms，下一次输入仍获 Perfect |

另在四倍 CPU 降速、同一 2-vCPU 执行器持续跑整曲回归的条件下，分别采样四种画质。高和极致画质触发分辨率降级。

| 画质 | Canvas 初始 → 结束 | FPS | P95 帧间隔 |
| --- | --- | ---: | ---: |
| 低 | 915×412 → 915×412 | 60 | 16.7 ms |
| 中 | 1144×515 → 1144×515 | 54 | 33.4 ms |
| 高 | 1418×639 → 915×412 | 47 | 33.4 ms |
| 极致 | 1830×824 → 1144×515 | 41 | 50.1 ms |

性能数字属于上述采样条件，实体设备结果取决于其浏览器、屏幕和音频硬件。[性能采样](evidence/performance-vercel.json) · [刷新率与阻塞验证](evidence/refresh-vercel.json) · [画质验证](evidence/quality-matrix.json)

## 线上数据恢复

上线后用临时账号写入个人档案，再从固定提交重新部署生产。新浏览器会话成功登录并读取部署前的档案，随后删除验证账号。生产健康检查确认 `blob-postgres` 就绪。并行注册及修改两个临时档案均通过，各自结果独立保存。内部 API 变更还经过跨来源拒绝、无效参数、错误媒体类型、大请求体和共享认证频率限制验证。[API 验证](evidence/api-hardening.json) · [生产并发验证](evidence/cloud-concurrency.json)

正式站在 Chromium 非隐身测试配置中通过 PWA 安装条件检查。断网后对缓存歌曲发起字节范围请求，返回 HTTP 206 和预期的 256 字节。[PWA 测试](evidence/pwa-vercel.json)

## 截图

正式站《RED SHIFT》EXPERT 的演奏和结算来自完整浏览器自动化试玩。该次试玩以游客模式进行，记录未上传全球榜。原始截图的移动视口为 844×390 CSS 像素，设备像素比为 3。仓库中的 WebP 从实际截图转换。

- [横屏主界面](screenshots/home-landscape.webp)
- [横屏选曲](screenshots/library-landscape.webp)
- [横屏演奏](screenshots/game-landscape.webp)
- [横屏结算](screenshots/result-landscape.webp)
- [桌面角色档案](screenshots/operator-desktop.webp)
- [竖屏降级提示](screenshots/rotation.webp)

## 12 月 12 日视觉更新

三轮修改分别为角色构图与标题（`f7c1c70`）、插画封面与试听唱片（`f7df0e6`）、发光轨道和结算演出（`1779ebe`）。正式站部署为 `dpl_EEpik2e4gdcb7e5kmg4Q9zvihCQh`。

浏览器切到曲库末尾的《LED》时检查了 667 × 300、844 × 390、915 × 412、1080 × 810、1280 × 720 五种视口，返回键、封面、三档难度、演奏、试听、离线和前后切换共十处均在视口内。修复了切歌时背景超出容器导致整页横移的问题。

正式站 Chromium 的 iPhone 横屏模拟中，《RED SHIFT》EXPERT 自动演奏至结算，351 PERFECT、3 GREAT、0 GOOD、0 MISS，得分 997,881。游客测试未上传排行榜。[首页](screenshots/polished/home.webp) · [选曲](screenshots/polished/library.webp) · [试听](screenshots/polished/guest.webp) · [演奏](screenshots/polished/game.webp) · [结算](screenshots/polished/result.webp)
