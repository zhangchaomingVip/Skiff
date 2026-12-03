# 038 · 联网搜索引擎：Wi-Fi 式列表与 DeepSeek / 自建引擎

状态：已完成。创建日期：2026-12-04。参考物是 iOS「无线局域网」选择界面（截图只用于本地比对）。

来源需求：按苹果手机的 Wi-Fi 选择界面改造设置里的「联网搜索」，并把引擎从 2 个扩到 4 个（新增 DeepSeek 与自建）。前面讨论过的取舍记录在本文「为什么不整套照搬」一节。

## 背景与目标

原来的「联网搜索」是一张卡片：标题 + 状态 chip + 开关，打开开关后长出一张表单（引擎 SegmentedControl + Key 输入 + 保存）。

三个具体问题：

1. `get_web_search_status` 一直返回 `configuredProviders`，但界面从来没展示过，用户必须切到某个引擎才知道它要不要 Key——切换本身会写配置文件。
2. SegmentedControl 只能表达「N 选一」，表达不了「未配置 / 已配置 / 验证失败」这些真正决定能不能用的状态。
3. `showConfiguration = enabled || !configured` 让整个面板随开关改变长度，跳。

iOS 的 Wi-Fi 界面解决的正是同一类问题：一个总开关、一组互斥目标、每一项的可用状态、每一项的详情下钻。所以借它的**结构**。

## 范围与行为约定

### 1. 引擎列表（结构来自 Wi-Fi）

一个 `settings-group` 里每个引擎一行，行内是 radio + 标题 + 副标题（该引擎的实际状态）+ 尾部 `ⓘ`。

- 副标题写状态，不写宣传语：`未配置 API Key` / `Key …6d93` / `Key …6d93 · 验证通过` / `Key …6d93 · 验证失败` / `自建` 行为 `http://127.0.0.1:8080`。
- 点已配置的行 = 切换引擎（相当于加入网络）；点未配置的行 = 展开它的表单（相当于输入密码），不切换。
- `ⓘ` 永远只展开/收起详情，不附带任何写操作。
- 列表在总开关关闭时仍然完整显示（和关掉 Wi-Fi 后仍能看到网络列表一致），只是行不可点。
- 方向键 / Home / End 在 radio 之间移动并选中，语义上是 `radiogroup`。

### 2. 详情下钻

同一时刻只展开一行。表单在行内展开而不是弹窗：

- 托管引擎：`获取 Key（含免费额度）↗` + Key 输入；已保存的 Key 只显示掩码，点输入框才变成空白的替换框，此时才出现「取消」。外链保留 `href` 便于复制，但点击走 `open_url` 命令交给系统浏览器——在桌面窗口里 `target="_blank"` 只会尝试开一个新 webview，表现就是「点了没反应」（修前一直如此）。对话里搜索结果卡片的链接有同一个问题，一并改成同一条路径。
- 自建引擎：`接口地址` + `API Key（可选）`。地址是必填，key 只在反向代理要求时才需要。地址为空时「保存」不可点。
- 已保存时行内提供「测试」，走 `validate_web_search(provider)`；自建引擎没有 Key 可清除，因此清除入口是显式的「清除配置」按钮，而不是 Key 输入框里的 ✕。
- 保存即启用：`save_web_search_key` 同时把该引擎设为当前引擎（和输入密码后自动连接一致），按钮文案相应变成「保存并启用」。

### 3. 引擎与协议

| provider | 搜索 | 读取网页 | 凭证 | 域名/时间过滤 |
| --- | --- | --- | --- | --- |
| `tavily` | `POST api.tavily.com/search` | Extract | `tavilyApiKey` | 原生字段 |
| `exa` | `POST api.exa.ai/search` | Contents | `exaApiKey` | 原生字段 + `startPublishedDate` |
| `deepseek` | `POST api.deepseek.com/v1/tools/search` | Fetch | `deepseekApiKey` | 查询语法 `site:` / `-site:` / `after:` |
| `custom` | `GET {base}/search?q=&format=json`（SearXNG） | 无，直接本地直连 | `customBaseUrl` + 可选 `customApiKey` | 查询语法 + 原生 `time_range` |

DeepSeek 的接口以官方文档 `api-docs.deepseek.com/zh-cn/guides/search` 为准：Search 返回 `results[]` 的 `summary`（600–800 字）与 `snippet`，`query` 上限 128 字符；Fetch 传 URL 返回 Markdown。运行时只请求 `summary`（`need_content: false`），避免整页正文进上下文。

自建引擎按 SearXNG 的 JSON 接口说话，这是自建检索的事实标准；MCP 风格的端点（例如某产品里的 `http://127.0.0.1:3425/mcp/…`）不在支持范围，地址写错时会在校验阶段就报「返回的不是搜索 JSON」。

### 4. 契约变化

- `WebSearchStatus` 增加 `engines: [{ provider, configured, keyHint, baseUrl }]`（按显示顺序），删掉永远是 `null` 的 `validated` / `validationMessage`。
- `validate_web_search(provider?)` 只校验一个引擎，返回 `{ provider, ok, message }`，不再返回整份状态，也不再隐式切换引擎。
- `save_web_search_key(provider, apiKey?, baseUrl?)`：`apiKey` 传 `null` 表示「保留已存的 Key」，这样只改自建地址时不会把 Key 清掉。
- `clear_web_search_key(provider?)`：按引擎清除；自建引擎连地址一起清。
- `set_web_search_provider` 拒绝切到未配置的引擎。
- 校验结果的存活范围从前端的一个值改成按引擎的映射，重新保存某个引擎只丢弃它自己的结果。

### 5. 为什么不整套照搬 iOS

- 点一下就连接在 Wi-Fi 是零成本的；切换搜索引擎会换 Key、换额度、换结果质量。所以「点已配置的行才切换，未配置的行只展开表单」这条边界必须保留。
- iOS 的圆角彩图卡片和 ~60px 行高在桌面设置面板里太松，行内复用 `settings-group` / `settings-row` 与现有 token。
- 不编造状态词：iOS 的「隐私警告」是真实安全状态，这里对应的是「扩展未安装 / 待重载 / Key 未配置 / 验证失败」。
- 信号强度没有对等物，不做「引擎质量条」。

## 验证

- `cargo test --manifest-path src-tauri/Cargo.toml --lib`：141 通过（`search::` 11 项，覆盖引擎顺序、按地址判定自建引擎已配置、地址规范化与拒绝、legacy `apiKey` 只归 Tavily）。
- `npm test`：514 通过，其中 `tests/webSearchExtension.test.ts` 34 项，新增 DeepSeek 查询语法、128 字符上限、Fetch 读取、SearXNG JSON、地址必填、403/401/402 话术。
- `npm run test:styles`：0 错误、对比度 0 失败。
- `npm run check:ui`、`tsc`：通过。
- `node tests/web-search-settings.browser.mjs http://localhost:1421`：浅色 / 深色各跑一遍，覆盖 4 行列表、未配置行不抢选中、保存自动校验一次、切换不校验、按引擎保留校验结果、仅填地址即可保存、清除后回到未配置、600×400 无横向溢出；截图在 `dist/web-search-settings-{light,dark}.png` 与 `dist/web-search-setup-{light,dark}.png`。
- `node tests/browser-settings.browser.mjs http://localhost:1421`：通过（同一页面上的浏览器设置未受影响）。
- `tests/web-search-settings.browser.mjs` 新增断言：点击「获取 Key」会调用 `open_url` 且地址正确、窗口不发生跳转，防止 `_blank` 死链回归。
- `tests/process-status.browser.mjs` 与 `tests/settings.browser.mjs` 在本机缺 `playwright` 包（只有 `playwright-core`），未能运行；`ToolSearchResults` 的改动只加了 `onClick`，`href`/数量断言不受影响。
- 未验证：真实联网搜索（Tavily / Exa / DeepSeek / 自建各一次实网调用）与 `npm run test:cdp` 全链路；两者都需要真实凭据或本地 SearXNG，留待用户环境确认。

> 2026-12-05：这里的引擎列表已改成独立卡片样式（框架统一见 [039](../039-settings-card-consistency/task.md)），交互与文案不变。

> 2026-12-06：列表形态与可见性再次调整，以文末为准——引擎回到父级容器内做 inset 行（不再一品一卡）、每行压成单行三列（名称 / 凭据 / 主机）、`ⓘ` 换成 chevron、去掉中文副标题与「运行正常」chip，并且**总开关关闭时整个列表折叠**（条目 1「列表仍然完整显示」与此相反，已废弃）。详见 [039 末节](../039-settings-card-consistency/task.md)。
