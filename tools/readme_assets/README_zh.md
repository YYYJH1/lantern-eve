<p align="center"><a href="README.md">English</a> · <b>简体中文</b></p>

# README 配图

这个目录里的脚本生成两份 README 用的配图，输出到 `docs/assets/`。运行需要 Node 22、ffmpeg 和 Chromium 的无头 shell，无需给项目安装额外的包。

```
export CHROME_BIN=/path/to/chrome-headless-shell
```

可以用 `CHROME_BIN` 指定浏览器。默认查找 `npx playwright install chromium` 安装的无头 shell。设了 `PLAYWRIGHT_BROWSERS_PATH` 就在那里找，否则在 Linux 上到 `~/.cache/ms-playwright` 下找。Chromium 以无痕模式启动，配置和临时文件放在 `--tmp` 指定的目录，默认用系统的临时目录。中文需要安装 Noto Sans CJK SC。若要使用 `PATH` 之外的 ffmpeg，设置 `FFMPEG`。

## 插图

`figures/` 里的 `banner` 和 `architecture` 各有一份 HTML，都是圆角卡片。每份文件用两种语言的 span 保存文字，`figures.css` 提供深浅配色，因此可以导出四张图。`connect.js` 负责画方框间的箭头。标题沿用 `web/public/fonts` 下的游戏字体。

```
node tools/readme_assets/build.mjs
```

脚本以 2 倍像素比、256 色调色板生成 `docs/assets/<figure>-<en|zh>-<light|dark>.png`。PNG 大于 400 KiB 会报错。用 `--only banner`、`--lang zh` 或 `--theme dark` 选图，`--colors 0` 保留真彩色，`--out DIR` 和 `--tmp DIR` 指定目录。要在浏览器里看源图，可以打开 `figures/banner.html?theme=dark&lang=zh`。

## 页面的截图

`capture_page.mjs` 用本地回环地址上的空闲端口提供 `web/dist-e2e`。脚本通过 Chrome DevTools Protocol 操作测试版页面并截图，游戏核心照常在 Pyodide 里运行。先构建测试版，再运行脚本。

```
(cd web && npm ci && npm run build:e2e)
node tools/readme_assets/capture_page.mjs
```

以下四种图都有中英文和深浅主题。

- `play-<lang>-<theme>.gif` 跟着首日带教走。族长托总管借料，李老太提起李二的传闻，总管一路问到周家伙计。到了茶馆，总管接住街坊的疑问，请伙计说说亲眼见到了什么。演示接着拍李大的应允和次日送料，最后由 ffmpeg 合成 GIF。
- `notebook-<lang>-<theme>.png` 截取第一次比对后的见闻簿。左页须看得到判断结果，右页须露出讲稿第三栏和该栏的全部选项。单用 `--only notebook` 时，脚本在这里结束。
  - 截图前先收起红签、对话条和人物卡，按没有带教提示时的高度展开册子。簿里的记录全部保留。裁切线取纸边内侧的墨线。
  - 两页各自滚动，避开会截断标题、段落、列表项或按钮的位置。优先选能多显示提示、已比记录的标题和内容的位置，条件相同时取最靠上的一处。若「翻页」上方只露出一截分隔线，就垫高页尾遮住它。
  - 截图后再读两页的滚动位置。若有条目被截断，脚本报错。
- `ending-<lang>-<theme>.png` 取一局无人操作的一日游戏，截取结局里的传话树。标题提到传闻的最初和最后版本，树里的节点记录这局里确实听到的话。脚本核对标题和每个人名下的文字，标题里的最后一个版本没出现在树上时就报错。
- `festival-<lang>-<theme>.png` 取圆满结局的灯会夜。脚本在第一拍用测试动作召集两家、备好竹木料、说清真相并促成和解，接着让三天的游戏走到终夜。`--night-at` 在演出时钟上选时刻，默认截结束前三秒半。此时镜头已拉到全镇，游灯队伍往祠堂走，主灯已点亮，河灯顺水漂，画面上有结尾文字。窗口为 1280 × 640，成图宽 1,760 像素，是两份 README 显示宽度的两倍，256 色时体积小于 400 KiB。

录制从开场页开始，游戏先暂停。要点击按钮时先停住时钟，走路和谈话时逐拍推进。两个场景之间若隔着大半天，就让时钟快进，到下一张卡片或约好的时间再停。截图前等地图上的人走稳，固定动画时钟，并结束 CSS 过渡。

改了页面或核心，先重新构建 `web/dist-e2e`，再生成配图。

- `--only gif,notebook,ending,festival`、`--lang en,zh` 和 `--theme light,dark` 选要做哪些图，默认全做。`--seed N` 设结局那一局的种子，默认是 4927，这一局的树里有标题上的两句话。第一天和灯会夜各有自己的种子。`--night-at S` 取灯会夜的某一秒，也可以给一串秒数，这时每张图的文件名里带上它那一秒。
- `--fps` 和 `--width` 设 GIF 的帧率（默认 10）和宽度（默认 880，就是两份 README 显示它的宽度）。GIF 必须小于 `--max-mb`（默认 4），超了脚本就减少颜色数，直到够小。PNG 必须小于 400 KiB。
- `--jobs N` 设同时做几张图（默认 2），每张图用自己的浏览器。
- `--out DIR` 设图放在哪里（默认 `docs/assets`），`--dist DIR` 选用哪一个测试版（默认 `web/dist-e2e`）。`--chrome FILE`、`--tmp DIR` 和 `--keep` 设用哪个浏览器、临时文件放在哪个目录，以及要不要留下临时文件。
- `--help` 列出全部选项。
