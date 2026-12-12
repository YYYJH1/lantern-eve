<p align="center"><a href="development.md">English</a> · <b>简体中文</b></p>

# 开发说明

## 一份核心，两种宿主

<p align="center"><picture>
<source media="(prefers-color-scheme: dark)" srcset="assets/architecture-zh-dark.png">
<img alt="一份 Python 核心配两种宿主，一种是浏览器里跑 Pyodide 的 worker，一种是 Python 服务端。两种宿主共用一个网页客户端。录像能一拍不差地重放出同一局。" src="assets/architecture-zh-light.png" width="920"></picture></p>

`lantern_core` 是游戏的状态机。宿主每拍把 JSON 输入交给核心，再接收这一拍的 JSON 输出。时钟、文件和网络由宿主管理。玩家操作、模型结果、暂停等会改变状态的输入，宿主在收到时编号并记进录像。回放按这个顺序重新交给核心。状态由整数、字符串、布尔值、`null`、列表和对象组成，同一局在 CPython 和 Pyodide 下逐拍得到相同的 SHA-256。

浏览器宿主在模块 worker 里通过 Pyodide 运行核心。服务端宿主使用 CPython 和 asyncio。两种宿主的接口约定见 `core/lantern_core/api.py` 的文档字符串。

`lantern-eve play` 在 `127.0.0.1` 运行服务端宿主，提供构建好的网页，并为每局开一个会话。会话给收到的输入编号，用固定步长推进核心，把模型请求交给传输层，并记录核心实际采用的输入。页面经 WebSocket 和会话通信，消息格式见 `host_server/lantern_eve/protocol.py`。录像写入 `runs/`，格式与浏览器宿主一致，可以直接交给 `lantern_core.replay.rebuild`。连接方式见 [网页客户端说明](../web/README_zh.md)。

## 目录

| 路径 | 里面是什么 |
|---|---|
| `core/` | `lantern_core`，也就是世界本身。只用标准库，所以同一个 wheel 在 CPython 和 Pyodide 里都能跑 |
| `host_server/` | `lantern_eve`，即服务端宿主：asyncio，模型的传输层，经 WebSocket 推帧，批量跑局 |
| `web/` | 网页客户端（TypeScript、PixiJS、Preact）和浏览器宿主 |
| `configs/` | `providers.example.toml`，服务端宿主的提供方文件示例（见 [models_zh.md](models_zh.md)） |
| `content/` | 谓词和动机表、句式、回答校验词表、实体、剧本、双语台词、地图、人物表、模型提示词和编译后的 JSON |
| `tools/` | `check_content.py` 和 `*_content.py` 校验并编译内容。[精灵](../tools/sprite-kit/README_zh.md)、[字库](../tools/fonts/README_zh.md)、[纸边和笔画](../tools/ink_ui/README_zh.md)、[README 配图](../tools/readme_assets/README_zh.md)各有生成脚本。`bots/` 里的自动玩家按规则行动，`balance.py` 和 `follow_report.py` 运行并统计整局结果 |
| `tests/` | 核心、内容和两种宿主的 pytest，以及跨宿主的哈希比对 |
| `docs/` | 文档，以及文档里的配图（在 `docs/assets/`） |

## 改一段对白

先在 `content/scripts/broken_bridge.yaml` 查清人物在什么时辰知道哪件事。问到断栏时，周家伙计向掌柜说过在桥边见到李二。总管另行追问，才可能听到找灯的细节。茶馆里核对原话时，应当保留这个先后。

人物的答话在 `content/lines/`。时间、地点和动机由 `content/tables/sentences.yaml` 提供。总管开口时，`web/src/page/play.ts` 根据谈话对象选择问句。中英文见 `web/src/i18n/zh.ts` 和 `en.ts`。先顺着李老太、茶馆老板娘、周家伙计问一遍，再分别听伙计在场和缺席时的澄清。

查验、见闻簿和转述预览共用 `core/lantern_core/world/bridge/notebook.py` 的 `record_text`。桥墩上的断木和水痕可以写入记录。栏杆是否毁于秋汛，要留给玩家判断。见闻簿的「回看问话」在 `web/src/page/case-notes.ts` 核对目击者和所见之事。换成听来的转述，问话就不该出现。

宣读后从原稿翻到见闻，再改动一栏。用 `web/src/page/hearing.ts` 核对原稿写的是当时的选择与出处。读入只有结果的旧档，只显示结果。改过伙计的台词，要试周掌柜在场、后来才得知和始终没听说三种情形。见 `web/src/page/clerk.ts`。

《失灯》的四种经过共用一间扎灯坊。时钟和行动在 `web/src/page/lantern-days.ts`，旧书签由 `web/src/page/preview-bookmark.ts` 读取。改动后检查 `web/test/unit/lantern-days.spec.ts` 和 `web/test/e2e/guide-opening.spec.ts`，试漏看后补问、指错后改选，以及找灯和帮工赶在同一天的情形。

《外乡人》里，来客有三种身世，随身带的都是同一盏样灯。在 `web/src/page/stranger.ts` 核对时辰，在 `web/src/page/ui/stranger.tsx` 对读问答。试试第三天错过货郎。到了第六天，总管凭手头的记录还能问出什么？见 `web/test/unit/stranger.spec.ts` 和 `web/test/e2e/guide-opening.spec.ts`。

改完源文件，运行 `uv run python tools/check_content.py` 重新生成游戏数据。若新增汉字，按[字库说明](../tools/fonts/README_zh.md)更新字体。用旧档核对早报、见闻簿与灯会后的记录。排队中的对话请求也会写进录像，改动措辞后要逐拍比较回放。

## 检查

```bash
uv sync
npm ci --prefix tests/cross_host
uv run ruff check .
uv run ruff format --check .
uv run python tools/check_content.py --check
uv run python tools/fonts/build.py --check
uv run pytest -q -n 8
uv run lantern-eve batch --seeds 1-3 --ticks 500
npm --prefix web ci
npm --prefix web exec -- playwright install chromium
npm --prefix web run test:e2e
```

`pytest -n 8` 用 pytest-xdist 开八个进程。跨宿主测试需要先运行 `npm ci --prefix tests/cross_host`，页面产物测试需要先构建 `web/dist`。各自的依赖缺失时，pytest 会跳过对应测试。

`lantern-eve batch` 默认跑演示场景 `m0`，加 `--scenario bridge` 可跑澄溪镇。批跑不需要打开页面。命令为每个种子打印最后的拍号和状态哈希，同一个种子重复运行的输出应当一致。

推送到 `main` 或打开 pull request 时会运行 CI，也可以在 Actions 页面手动启动。Fork 里的工作流只手动运行。Python 3.12 和 3.14 上检查 Ruff、内容、字体和 pytest。Node 22 和 Pyodide 314 上做跨宿主比对，跳过比对也算失败。浏览器测试使用 Chromium，按耗时分给多台运行机，每周还会独立跑一轮。[浏览器测试清单](../web/README_zh.md#测试)
