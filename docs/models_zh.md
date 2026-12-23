<p align="center"><a href="models.md">English</a> · <b>简体中文</b></p>

# 模型

游戏规则决定人物知道什么、肯说什么，以及能不能答应总管。总管提问，或者把一件事告诉人物时，模型可以按人物的口吻组织回话。请求和许诺由预写的台词回答。有模型可用时，还可以[自己打一句话](#在谈话里打字)。关闭模型即可用预写台词玩完整局。

浏览器玩家在「模型来源」菜单里选择提供方。服务端的 `lantern-eve play` 支持兼容 OpenAI chat-completions 的服务，包括阿里云百炼、DeepSeek，以及本机的 vLLM 和 Ollama。提供方文件指定每档使用的服务和模型，以及云端计价、排队和超时设置。

## 在谈话里打字

有模型可用时，谈话里多一个输入框，一句话最多 200 个字。经济档的模型判断这句话指的是眼下能做的哪一件事，页面写出「你是说：……」，玩家确认后，总管才会照做。打字这一步不花游戏里的时间。模型认不出来，或者没有等到回音时，页面会提示，原话留在框里。

人物随后回应这句话。遇到请求和许诺，人物先用预写的台词答应、拒绝或提出条件，模型可以再接一句，照应总管刚才说的话。请求的说法也有影响。经济档的模型会给它打分，说得中听，人物稍微容易答应，说得难听，就稍微难一些。

打的字会发给所选的模型服务，也会写进存档和录像。

## 在浏览器里

浏览器可以选择下面的提供方，也可以关闭模型调用。要密钥的服务使用玩家自己的密钥。Worker 把密钥留在内存里，只发给对应的提供方。勾选「记在这台设备上」时，浏览器才保存密钥。本机 Ollama 无需密钥。

| 提供方 | 地址 | 经济档 | 高阶档 |
|---|---|---|---|
| 阿里云百炼 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-flash` | `qwen-plus` |
| DeepSeek | `https://api.deepseek.com` | `deepseek-flash` | `deepseek-v4-pro` |
| Ollama | `http://localhost:11434/v1` | 页面里填的模型（一开始是 `qwen3.5:4b`） | 同左 |

浏览器用流式 `POST {地址}/chat/completions` 请求。调用超过 8 秒，游戏改用预写台词。每局预算默认 3 元，各提供方都按 `qwen-flash` 和 `qwen-plus` 的标价折算用量，包括 Ollama。达到预算的 70% 时停用高阶档，达到 90% 时停用所有模型。

Ollama 要先放行页面所在的源。`localhost` 和 `127.0.0.1` 上的页面默认放行。别的源，比如 https://yyyjh1.github.io 这个站点，要在启动 Ollama 时写进 `OLLAMA_ORIGINS`。公网上的 https 页面访问 `http://localhost`，算是本地网络请求，Chrome 要等玩家在权限提示里点了同意才放行。

## 在服务端宿主上

把 `configs/providers.example.toml` 复制成 `configs/providers.toml`，这个文件不进 git。按需要改好以后，用环境变量把密钥交给进程，变量名写在文件里。

```bash
cp configs/providers.example.toml configs/providers.toml
export DASHSCOPE_API_KEY=...        # 密钥不写进任何文件
uv run lantern-eve play --provider-config configs/providers.toml --open
```

`play` 先打印服务地址，再列出每档的模型、提供方、地址和价格。指定提供方文件后，`welcome` 消息会把传输方式报为 `openai`。经济档配好提供方和所需的密钥时，其中的 `model` 为真。加上 `--transport mock` 可继续使用 mock 传输，预算仍取文件里的价格。服务价格变动时，请同步更新配置。

只用本机模型的一局，不要密钥，也不花钱。把两个云端档都放到本机的提供方上，价格写 0，因为云端档一定要有价格。

```toml
[providers.home]
kind = "ollama"

[tiers.cheap]
provider = "home"
model = "qwen3.5:4b"
price_in = 0
price_out = 0

[tiers.strong]
provider = "home"
model = "qwen3.5:4b"
price_in = 0
price_out = 0
```

`uv run lantern-eve batch --provider-config FILE` 从不调用模型，因为锁步的一局按拍计时，mock 也按拍作答。它把文件里的价格和上限带进这一局，也就写进了录像的文件头。

## 提供方文件

文件用 TOML 写。这里没列出的键都算错，免得把手误当成设置。顶层还可以写 `version = 1`，版本号只有 1 这一个。

### 提供方

每个 `[providers.<name>]` 表是一个服务。`kind` 会补上地址、密钥变量的名字和关掉思考的字段，每一项都能改成别的值。

| kind | 地址 | 密钥变量 | 关掉思考的字段 |
|---|---|---|---|
| `bailian` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `DASHSCOPE_API_KEY` | `enable_thinking: false` |
| `deepseek` | `https://api.deepseek.com` | `DEEPSEEK_API_KEY` | `thinking: {"type": "disabled"}` |
| `ollama` | `http://localhost:11434/v1` | 无 | `reasoning_effort: "none"` |
| `vllm` | `http://localhost:8000/v1` | 无 | `chat_template_kwargs: {"enable_thinking": false}` |
| `openai` | 要自己写 `base_url` | `OPENAI_API_KEY` | 无 |

| 键 | 含义 |
|---|---|
| `kind` | 上表里的一种，不写就是 `openai` |
| `base_url` | 调用发往 `{base_url}/chat/completions`。地址里不能带凭据、查询串或片段 |
| `api_key_env` | 放密钥的环境变量叫什么。空字符串表示不用密钥 |
| `extra_body` | 每个请求体里都加上的字段，关掉思考的开关就写在这里。它不能设 `model`、`messages`、`max_tokens`、`max_completion_tokens` 和 `stream` |
| `max_output_tokens` | 这个提供方每次调用的输出上限，只能比游戏要的上限低，不能更高 |
| `max_tokens_field` | `max_tokens`（默认）或 `max_completion_tokens`，看服务认哪一个 |

默认配置关闭模型思考，并限制每次生成的长度，使费用落在预留额度内。模型若拒绝未知字段，可把 `extra_body` 设为 `{}`。需要密钥的远程服务须使用 HTTPS，读取配置时会拒绝非本机的明文 HTTP 地址。

### 档位

在 `[tiers.<tier>]` 中指定 `provider` 和 `model`。经济档 `cheap` 和高阶档 `strong` 为必填项，两档都要填写 `price_in` 和 `price_out`，单位为元／百万 token。本机档 `local` 可选，游戏不计费。宿主探测到本机模型后才会启用这一档，所有请求均发往本机提供方。

### 价格与预算

这些价格会变成游戏配置里的 `price_cheap_in`、`price_cheap_out`、`price_strong_in` 和 `price_strong_out`，单位换成微元每百万 token，向上取整。`[game] budget_yuan` 变成 `budget_cap`。核心的闸门和每份录像的文件头都看得到它们。不给调用计价的场景（`m0`）不收这些键，宿主也不传给它。`--config KEY=VALUE` 设的值比文件里的优先。

`--prices FILE` 读一份 YAML 或 TOML 写的价目表，表名是 `prices`，每个模型一行。

```yaml
prices:
  qwen-flash:
    input_per_mtok: 0.15
    output_per_mtok: 1.5
    currency: CNY
```

价目表中若有对应模型，以该行价格为准。其他字段会被忽略。币种必须是 `CNY`。若价目表和提供方文件都缺少某个云端档的价格，程序会报错。

### 队列与计时

队列分四级，1 级最先，4 级最后。每当有空位，从优先级最高的非空队列取最早到达的请求。已发出的请求继续运行。每档另有限制并发数的设置。

在 `[classes]` 中指定请求的级别，未列出的类别沿用 `default_class`。街坊答复总管时使用 `reply`，理解总管打的一句话时使用 `intent`，示例配置将两者列为 1 级。演示场景 `m0` 使用 `chatter`。

`intent` 类请求把温度设为 0。提供方若不接受这个值，可在 `extra_body` 里另设 `temperature`。

| 键 | 默认 | 含义 |
|---|---|---|
| `[queue] timeout_s` | 8 | 从游戏提出请求到拿到回答，最多等几秒。过了这个时间，游戏收到 `timeout`，改用写好的台词 |
| `[queue.timeouts]` | 无 | 某一级单独的秒数，比如 `4 = 30`，给 8 秒不合适的级用 |
| `[queue] thinking_s` | 3 | 1 级的回话晚到这么多秒，就给页面发一条 `thinking` 通知 |
| `[queue] late_s` | 30 | 已经超时的调用，还能再等它多久做完 |
| `[queue] connect_s` | 4 | 建立连接最多用几秒 |
| `[queue] probe_s` | 15 | 服务连不上时，隔几秒再去看一次 |
| `[queue] down_after` | 3 | 连续几次网络故障，就当这个服务连不上了 |
| `[queue] max_calls` | 0 | 一局最多调用几次，0 表示不限 |
| `[queue] default_class` | 3 | 没列出的类别算哪一级 |
| `[queue.concurrency]` | cheap 8，strong 3，local 2 | 每一档同时在途的调用数 |
| `[classes]` | 空 | 给每类请求定一个 1 到 4 的级别。示例文件写了 `reply = 1`、`intent = 1` 和 `chatter = 3` |

超时包含排队和请求在途的时间。还在排队的请求按零 token 记账。已经发出的请求超时后先记为用量不明，核心按预留额扣费。

请求超时后仍占用名额，直到调用结束。宿主不会换模型重试。若请求在 `late_s` 内返回，宿主上报实际用量，核心单独记账，不计入各档费用，也不重复扣费。迟到的答复不会显示，超时后返回的错误也不再上报。

核心发来取消时，宿主关掉连接，马上上报 `cancelled`。还在排队的请求，用量记零。已经发出去的请求，用量记为不明。已经做完的调用，答案照样交回来。核心不用这个答案，但照样记账。

服务端每次调用只接收一个 JSON 响应，核心按其中的 `usage` 记账。回话通过核心检查后才显示。超时按现实时间计算，游戏暂停时照常计时。并发上限按每局计算，服务器同时运行多局时，各局各有一份额度。

## 游戏怎么知道提供方的情况

有两件事核心自己看不到，由宿主告诉它。核心把每一条都记成一个 `host` 输入，所以重放时不用再去探测，也会做出同样的选择。

- `local_up` 表示本机服务的 `GET {base_url}/models` 列出了所选模型。未指定标签时也接受 `:latest`。宿主启动时检查一次，未找到模型就每隔 `probe_s` 秒重查。本机档连续发生 `down_after` 次网络故障时发出 `local_down`。列表恢复响应或调用成功后，再发出 `local_up`。
- `cloud_down`：cheap 和 strong 两档合起来连续 `down_after` 次网络故障，就发 `cloud_down`。云端连不上的这段时间，宿主每隔 `probe_s` 秒查看一遍它的各个服务，都有回应了就发 `cloud_up`。有一次调用通了，也会发 `cloud_up`。

网络故障包括连接失败、连接中断和代理拒绝建立隧道。超时、429 和 5xx 由游戏另行处理。`thinking` 消息只发给页面，带有请求编号，页面据此显示正在思考的人物。

## 密钥

- 文件里只写环境变量的名字，从不写密钥。一局开始时读一次密钥。
- 密钥只写进发给它那家提供方的调用里，放在 `Authorization` 头上，别处都不放。页面设不了密钥。宿主不理会 `configure` 消息，只回一条通知。
- 日志、回溯、错误信息和回话文字写出去之前，里面的密钥都换成 `[key]`。错误只带一个简短的代码，从不带服务说的原话。录像里没有密钥。
- 遇到重定向不跟过去。

## 代理

本机的提供方一律直连，不管环境变量怎么设。远程的提供方走 `HTTPS_PROXY`、`HTTP_PROXY` 和 `NO_PROXY` 指定的代理。`ALL_PROXY` 里的 SOCKS 代理不用。

## 错误代码

| 代码 | 含义 | 记账的用量 |
|---|---|---|
| `no_key` | 提供方的密钥变量是空的，什么也没发 | 零 |
| `no_provider` | 文件里没给这一档配提供方，什么也没发 | 零 |
| `call_cap` | 已经调用了 `max_calls` 次，什么也没发 | 零 |
| `http_<status>` | 服务回了这个状态码 | 4xx 记零，其余记不明 |
| `network` | 没连上，连接被切断，或者代理不肯建隧道 | 请求没发出去记零，否则记不明 |
| `bad_body` | 回答不是 JSON，没有候选项，或者大得离谱 | 不明 |
| `provider_error` | 回答是一个 `error` 对象 | 不明 |
| `timeout` | 到了宿主的超时，调用已经发出去了 | 不明 |
| `queue_timeout` | 到了宿主的超时，请求还在排队 | 零 |

## 几次真实调用

`tests/host_server/test_live_transport.py` 在 `m0` 中向实际服务发送至多 5 次请求，每次输出上限为 48 个 token。日志只记状态、延迟、token 数和核心账目。未在环境中指定提供方时，测试会跳过。若服务需要密钥，也须通过环境变量提供。

```bash
LANTERN_LIVE_PROVIDER=bailian uv run pytest tests/host_server/test_live_transport.py -s
```

`LANTERN_LIVE_PROVIDER` 取 `bailian`、`deepseek`、`ollama` 或 `vllm`。`LANTERN_LIVE_MODEL` 给两个云端档指定同一个模型，用 `vllm` 时必须设。`LANTERN_LIVE_BASE_URL` 换掉地址。
