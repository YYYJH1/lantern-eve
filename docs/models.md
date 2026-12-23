<p align="center"><b>English</b> · <a href="models_zh.md">简体中文</a></p>

# Models

The game rules determine what a townsperson knows, what they will share and whether they will agree to a request. When you ask a question or pass on some news, a model can word the reply in the character's voice. Requests and promises are answered with written lines. With a model available you can also [type a sentence of your own](#typing-in-a-conversation). The whole game can be played with written lines and the models switched off.

Browser players choose a provider in the model source menu. On the server host, `lantern-eve play` supports OpenAI-compatible chat completions, including Alibaba Bailian, DeepSeek, local vLLM and Ollama. The provider file assigns a service and model to each tier and sets cloud prices, queue priorities and timeouts.

## Typing in a conversation

When a model is available, a conversation has a box for a sentence of up to 200 characters. The economy tier picks the action the sentence means from those open to you at that moment. The page shows the action, and it happens only after you confirm it. Typing takes no game time. When the model cannot tell what you mean, or no answer comes, the page says so and keeps your words in the box.

The townsperson then answers what you said. A request or a promise is first answered with a written line that agrees, refuses or sets a condition, and a model may add one sentence about what you said. How you put a request matters too. The economy tier scores it, and a request put well is a little easier to agree to, one put badly a little harder.

What you type goes to the model service you choose and is kept in saves and replays.

## In the browser

Choose a provider below or leave model calls off. Providers that require a key use the player's own key. The worker holds it in memory and sends it only to that provider. The browser saves it when the player checks “remember on this device”. Local Ollama requires no key.

| Provider | Address | Economy tier | Strong tier |
|---|---|---|---|
| Alibaba Bailian | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-flash` | `qwen-plus` |
| DeepSeek | `https://api.deepseek.com` | `deepseek-flash` | `deepseek-v4-pro` |
| Ollama | `http://localhost:11434/v1` | the model named in the page (`qwen3.5:4b` at first) | the same |

The browser sends streaming `POST {address}/chat/completions` requests. After 8 seconds without a complete reply, the game uses a written line. Each game has a budget of 3 yuan by default. The browser uses the list prices of `qwen-flash` and `qwen-plus` for every provider, including Ollama. At 70% of the budget it disables the strong tier. At 90% it disables all model calls.

Ollama has to let the origin of the page in. Pages on `localhost` and `127.0.0.1` are allowed by default. Any other origin, such as the site at https://yyyjh1.github.io, has to be added with `OLLAMA_ORIGINS` when Ollama starts. A public https page that talks to `http://localhost` is a local network request, which Chrome allows only after the player accepts its permission prompt.

## On the server host

Copy `configs/providers.example.toml` to `configs/providers.toml` (git ignores that name), change what you need, and give the key to the process in the environment variable the file names:

```bash
cp configs/providers.example.toml configs/providers.toml
export DASHSCOPE_API_KEY=...        # the key never goes in a file
uv run lantern-eve play --provider-config configs/providers.toml --open
```

`play` prints the server address and shows each tier's model, provider, endpoint and price. With a provider file, the `welcome` message reports `openai` as its transport. Its `model` field is true when the economy tier has a provider and any key it needs. Pass `--transport mock` to use the mock with prices from the file. Update the file when provider prices change.

A game that uses only a model on this machine needs no key and costs nothing. Put both cloud tiers on the local provider and give them the price 0, since a cloud tier must have a price:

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

`uv run lantern-eve batch --provider-config FILE` never calls a model, because a lockstep game counts time in ticks and the mock answers in ticks. It takes the prices and the cap of the file into the game, and so into the header of the replay.

## The provider file

The file is TOML. A key that is not listed here is an error, so that a typo does not pass for a setting. The top level may also hold `version = 1`, the only version there is.

### Providers

Each `[providers.<name>]` table is one service. `kind` fills in the address, the name of the key variable and the field that switches thinking off. Every one of them can be set to something else.

| kind | address | key variable | switches thinking off |
|---|---|---|---|
| `bailian` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `DASHSCOPE_API_KEY` | `enable_thinking: false` |
| `deepseek` | `https://api.deepseek.com` | `DEEPSEEK_API_KEY` | `thinking: {"type": "disabled"}` |
| `ollama` | `http://localhost:11434/v1` | none | `reasoning_effort: "none"` |
| `vllm` | `http://localhost:8000/v1` | none | `chat_template_kwargs: {"enable_thinking": false}` |
| `openai` | `base_url` is required | `OPENAI_API_KEY` | nothing |

| key | meaning |
|---|---|
| `kind` | one of the kinds above, `openai` if left out |
| `base_url` | calls go to `{base_url}/chat/completions`. No credentials, query or fragment in it |
| `api_key_env` | the name of the environment variable that holds the key. An empty string means no key |
| `extra_body` | the fields added to every request body. This is where the thinking switch lives. It may not set `model`, `messages`, `max_tokens`, `max_completion_tokens` or `stream` |
| `max_output_tokens` | a cap on the output of every call to this provider, below what the game asks for and never above it |
| `max_tokens_field` | `max_tokens` (the default) or `max_completion_tokens`, whichever the service wants |

By default, the host disables model thinking and caps output length to stay within the amount reserved for a call. Set `extra_body` to `{}` if the model rejects unknown fields. For providers that require keys, the configuration reader rejects plain HTTP addresses outside the local machine.

### Tiers

Each `[tiers.<tier>]` table names a `provider` and a `model`. Configure both the economy tier (`cheap`) and the strong tier (`strong`), including `price_in` and `price_out` in yuan per million tokens. The optional `local` tier carries no charge in the game. It becomes available once the host detects the model and sends requests only to the local provider.

### Prices and the budget

The prices become the config keys `price_cheap_in`, `price_cheap_out`, `price_strong_in` and `price_strong_out` of the game, in micro-yuan per million tokens, rounded up. `[game] budget_yuan` becomes `budget_cap`. The core's gate and the header of every replay see them. A scenario that does not meter its calls (`m0`) takes none of these keys and is given none. What `--config KEY=VALUE` sets wins over the file.

`--prices FILE` takes a price list in YAML or TOML, a `prices` table with a row for each model:

```yaml
prices:
  qwen-flash:
    input_per_mtok: 0.15
    output_per_mtok: 1.5
    currency: CNY
```

A matching model in the price list overrides the price in the provider file. The reader ignores extra fields and requires `CNY`. It reports an error if a cloud tier has no price in either file.

### Queue and timing

Queues run from priority 1 (first) to 4 (last). Each free slot goes to the oldest waiting call in the highest-priority nonempty queue. Calls already in progress keep their slots. Each tier has its own concurrency limit.

Assign priorities in `[classes]`. Unlisted classes use `default_class`. The example assigns priority 1 to `reply`, the townspeople’s answers to the manager, and to `intent`, the meaning of a typed sentence. The `m0` demo uses `chatter`.

Requests of the class `intent` ask for a temperature of 0. If a provider refuses that value, set `temperature` in its `extra_body`.

| key | default | meaning |
|---|---|---|
| `[queue] timeout_s` | 8 | seconds from the moment the game asks to the answer. After that the game gets `timeout` and uses a written line |
| `[queue.timeouts]` | none | seconds for a class, such as `4 = 30`, where 8 is not right |
| `[queue] thinking_s` | 3 | a class 1 reply this late is announced to the page as a `thinking` notice |
| `[queue] late_s` | 30 | how long a call that has timed out may still finish |
| `[queue] connect_s` | 4 | seconds to open a connection |
| `[queue] probe_s` | 15 | seconds between looks at a service that is down |
| `[queue] down_after` | 3 | network failures in a row that mark a service down |
| `[queue] max_calls` | 0 | a hard cap on the calls of one game, 0 for none |
| `[queue] default_class` | 3 | the class of a category that is not listed |
| `[queue.concurrency]` | cheap 8, strong 3, local 2 | calls in flight per tier |
| `[classes]` | empty | a class from 1 to 4 for each category of request. The example file lists `reply = 1`, `intent = 1` and `chatter = 3` |

The timeout covers time spent in the queue and in flight. A request still in the queue is recorded at zero tokens. A request already sent is recorded with unknown usage, and the core charges the amount reserved for it.

A timed-out call holds its slot until it finishes. The host does not retry it on another model. If it succeeds within `late_s`, the host reports usage. The core records that usage separately from tier totals and charges nothing extra. The game discards late replies and the host ignores late errors.

A cancel from the core closes the connection and reports `cancelled` at once, with zero usage for a request that was still waiting and unknown usage for one that was out. A call that has already finished keeps its answer, which the core voids and still books.

The server host receives one JSON response per call, and the core reads its `usage` for billing. The page shows a reply after the core has checked the whole line. Timeouts use real time and continue during a pause. Each concurrent game has its own limits.

## What the game is told about the providers

The host tells the core two things that the core cannot see. The core records each as a `host` input, so a replay makes the same choices without probing anything.

- `local_up` signals that `GET {base_url}/models` on the local provider lists the selected model. A name without a tag also matches `:latest`. The host checks at startup and every `probe_s` seconds until it finds the model. After `down_after` consecutive network failures it sends `local_down`. It sends `local_up` again when the list responds or a call succeeds.
- `cloud_down` after `down_after` network failures in a row on the cheap and strong tiers together. While the cloud is down the host looks at its services every `probe_s` seconds, and `cloud_up` follows when every one of them answers, which a call that gets through also brings about.

Network failures include failed connections, dropped connections and refused proxy tunnels. The game handles timeouts, 429 and 5xx responses separately. Only the page receives `thinking`. It uses the request ID to show which character is thinking.

## Keys

- The file holds the name of an environment variable, never a key. The key is read once, when a game starts.
- A key goes into the `Authorization` header of calls to the provider that names it, and nowhere else. A page cannot set one. A `configure` message is ignored and answered with a notice.
- A key is replaced by `[key]` in every log line, traceback, error message and reply text before they are written, and an error carries a short code and never a word the service said. Replays hold no key.
- A redirect is not followed.

## Proxies

A provider on this machine is reached directly, whatever the environment says. A remote provider goes through the proxy named by `HTTPS_PROXY`, `HTTP_PROXY` and `NO_PROXY`. A SOCKS proxy in `ALL_PROXY` is not used.

## Error codes

| code | meaning | usage booked |
|---|---|---|
| `no_key` | the key variable of the provider is empty. Nothing was sent | zero |
| `no_provider` | the tier has no provider in the file. Nothing was sent | zero |
| `call_cap` | `max_calls` calls were made. Nothing was sent | zero |
| `http_<status>` | the service answered with that status | zero for 4xx, unknown otherwise |
| `network` | no connection, a connection cut, or a proxy that would not tunnel | zero if the request was not sent, unknown otherwise |
| `bad_body` | the answer was not JSON, had no choice, or was far too large | unknown |
| `provider_error` | the answer was an `error` object | unknown |
| `timeout` | the call was out when the host timeout passed | unknown |
| `queue_timeout` | the host timeout passed while the request still waited | zero |

## A few real calls

`tests/host_server/test_live_transport.py` runs `m0` with a live provider. It makes at most five calls with an output limit of 48 tokens each. It logs status, latency, token counts and the core ledger. The test skips when no provider is set. Supply a key in the environment if the service requires one.

```bash
LANTERN_LIVE_PROVIDER=bailian uv run pytest tests/host_server/test_live_transport.py -s
```

`LANTERN_LIVE_PROVIDER` is `bailian`, `deepseek`, `ollama` or `vllm`. `LANTERN_LIVE_MODEL` names one model for both cloud tiers (it is required for `vllm`), and `LANTERN_LIVE_BASE_URL` replaces the address.
