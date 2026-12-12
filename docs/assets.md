# 素材与设计参考

- `public/art/scene-*.webp` 由 OpenAI 图像生成制作。四位角色的服装、背景与世界观为本项目设计。
- `public/art/operator-*.webp` 是以上角色原设的透明全身立绘。独立场景由 `public/art/sector-*.webp` 提供，主界面与舞台共享四套场景。
- 十张专辑封面由 OpenAI 图像生成制作。图像生成使用条款见 [OpenAI Terms of Use](https://openai.com/policies/terms-of-use/)。
- 首发十首原创曲由项目内的 NumPy 合成器创作及渲染。用 FFmpeg 编码为 32 kHz 双声道 MP3。
- 应用标志与图标由项目绘制。界面使用系统字体回退。
- 设计参考为官方站点。参考 Arcaea 的谱面分层与曲目分级、CHUNITHM 的接触轨道视觉反馈，以及 maimai 的独立结算和演出节奏。[Arcaea](https://arcaea.lowiro.com/en) · [CHUNITHM](https://chunithm.sega.jp/) · [maimai](https://maimai.sega.jp/) · [Project SEKAI](https://pjsekai.sega.jp/) · [Muse Dash](https://musedash.peropero.net/)

Next.js、React、React DOM、node-postgres 和 Zod 使用 MIT 许可。PGlite 与 Vercel Blob SDK 使用 Apache-2.0 许可。依赖版本固定在项目锁文件。

## 网络客席曲目

| 录音 | 作者 | 发布与授权 |
| --- | --- | --- |
| Elevate | Fupi | [作者发布页与完整音轨](https://opengameart.org/content/elevate-instrument-tracks) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| i++（bright glitch d'n'b theme piano） | Gichco（obscure music） | [作者发布页与完整音轨](https://opengameart.org/content/bright-glitch-dnb-theme-piano) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| LED | ClaytonMM | [作者发布页与完整音轨](https://opengameart.org/content/led) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

三首录音均完整转码为 128 kbps MP3，随游戏分发并允许离线缓存。选曲试听播放其中 14 秒。客席封面为 OpenAI 图像生成的原创插画，分别表现云海滑翔、星云钢琴和夕照铁路；谱面由本项目制作。作者未参与游戏制作。

## 主界面与打击音

《Harbour Lights》为本项目原创的 100 BPM、16 小节循环音乐，包含电钢琴、和弦铺底、低音和鼓组。使用 NumPy 合成并由 FFmpeg 编码，运行 `python scripts/home-theme.py` 可重建 `public/theme.mp3`。选择、返回、确认和结算提示音由 Web Audio 实时合成。演奏打击音使用合成的低频鼓击、短促高频和尾音。

标题与成绩数字使用 Barlow Condensed ExtraBold Italic，由 @fontsource 提供，遵循 [SIL OFL 1.1](https://github.com/jpt/barlow/blob/main/OFL.txt)。
