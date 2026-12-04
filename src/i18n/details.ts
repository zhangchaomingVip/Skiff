import { translationColumn } from "./pairs.ts";

const entries = {
	allowOnce: ["允许本次", "Allow once"], deny: ["拒绝", "Deny"], cancelTurn: ["取消本轮", "Cancel turn"],
	commitCount_other: ["{{count}} 条提交", "{{count}} commits"],
	"deleteHistory": [
		"删除历史记录 {{name}}",
		"Delete history entry {{name}}"
	],
	"browserActionFailed": [
		"{{action}}失败",
		"{{action}} failed"
	],
	"closeTab": [
		"关闭 {{name}}",
		"Close {{name}}"
	],
	"zoom": [
		"网页缩放 {{percent}}%，点击恢复 100%",
		"Page zoom {{percent}}%; click to reset to 100%"
	],
	"permissions": [
		"{{selection}} · 实际：{{effective}}{{block}}",
		"{{selection}} · Effective: {{effective}}{{block}}"
	],
	"select": [
		"选择{{name}}",
		"Select {{name}}"
	],
	"revealFailed": [
		"无法在资源管理器中显示：{{detail}}",
		"Could not reveal in File Explorer: {{detail}}"
	],
	"selectAll": [
		"选择全部 {{name}}",
		"Select all {{name}}"
	],
	"selectFile": [
		"选择 {{path}}",
		"Select {{path}}"
	],
	"viewDiff": [
		"查看 Diff：{{path}}",
		"View diff: {{path}}"
	],
	"projectScope": [
		"项目范围：{{scope}}",
		"Project scope: {{scope}}"
	],
	"mergeParent": [
		"合并提交 · 与第一父提交 {{commit}} 比较",
		"Merge commit · Compared with first parent {{commit}}"
	],
	"parent": [
		"父提交 {{commit}}",
		"Parent {{commit}}"
	],
	"matchingCommits_other": [
		" · 匹配 {{count}} 条（搜索时隐藏连线）",
		" · {{count}} matches (lines hidden while searching)"
	],
	"fileTree": [
		"{{name}} 文件树",
		"{{name}} file tree"
	],
	"committed": [
		"已提交 {{commit}}",
		"Committed {{commit}}"
	],
	"pushing": [
		"已提交 {{commit}} → 正在推送…",
		"Committed {{commit}} → Pushing…"
	],
	"pushFailed": [
		"本地提交 {{commit}} 已创建并保留；{{detail}}",
		"Local commit {{commit}} was created and retained; {{detail}}"
	],
	"pushed": [
		"已提交并推送 {{commit}}",
		"Committed and pushed {{commit}}"
	],
	"localCommit": [
		"已创建本地提交 {{commit}}",
		"Created local commit {{commit}}"
	],
	"restored_other": [
		"已恢复 {{count}} 个文件到 HEAD",
		"Restored {{count}} files to HEAD"
	],
	"scope": [
		"范围：{{scope}}",
		"Scope: {{scope}}"
	],
	"gitBusy": [
		"仓库正在进行 {{operation}}，写操作已禁用。",
		"Repository operation {{operation}} is in progress. Writes are disabled."
	],
	"filesSelected_other": [
		"已选 {{count}} 个文件",
		"{{count}} files selected"
	],
	"rollbackConfirmation": [
		"项目：{{project}}。将永久丢弃 {{paths}} 的暂存区与工作区改动。未跟踪文件不会删除。",
		"Project: {{project}}. Permanently discard staged and working changes to {{paths}}. Untracked files will be retained."
	],
	"pushConfirmation_other": [
		"即将提交所选 {{count}} 个文件，并推送到远程。",
		"Commit the {{count}} selected files and push to the remote."
	],
	"addedLines_other": [
		"新增 {{count}} 行",
		"{{count}} lines added"
	],
	"removedLines_other": [
		"删除 {{count}} 行",
		"{{count}} lines removed"
	],
	"moreFiles_other": [
		"再显示 {{count}} 个文件",
		"Show {{count}} more files"
	],
	"changedFiles_other": [
		"{{label}} {{count}} 个文件",
		"{{label}} {{count}} files"
	],
	"deletedFiles_other": [
		"已删除 {{count}} 个文件",
		"Deleted {{count}} files"
	],
	"openFile": [
		"打开文件：{{path}}",
		"Open file: {{path}}"
	],
	"previewAsset": [
		"预览作品：{{name}}",
		"Preview asset: {{name}}"
	],
	"assetDetails": [
		"查看详情：{{name}}",
		"View details: {{name}}"
	],
	"allAssets": [
		"全部 {{count}}",
		"All {{count}}"
	],
	"imageAssets": [
		"图片 {{count}}",
		"Images {{count}}"
	],
	"videoAssets": [
		"视频 {{count}}",
		"Videos {{count}}"
	],
	"fillReference": [
		"点击图片填入当前{{slot}}位",
		"Click an image to fill the current {{slot}} slot"
	],
	"pages_other": [
		"{{count}} 个网页",
		"{{count}} web pages"
	],
	"pagesPreview_other": [
		"{{preview}} 等 {{count}} 个网页",
		"{{preview}} and others · {{count}} web pages"
	],
	"pagesList_other": [
		"{{preview}} · {{count}} 个网页",
		"{{preview}} · {{count}} web pages"
	],
	"toggleSources_other": [
		"{{action}}参考来源，共 {{count}} 个网页",
		"{{action}} sources, {{count}} web pages"
	],
	"sources_other": [
		"参考来源，共 {{count}} 个网页",
		"Sources, {{count}} web pages"
	],
	"allSources": [
		"展开全部 {{count}} 个",
		"Show all {{count}}"
	],
	"sourceLabel": [
		"来源 {{index}}：{{label}}",
		"Source {{index}}: {{label}}"
	],
	"source": [
		"来源 {{index}}",
		"Source {{index}}"
	],
	"unpriced_other": [
		"{{count}} 次未定价",
		"{{count}} unpriced requests"
	],
	"estimates_other": [
		"{{count}} 次按现价估算",
		"{{count}} estimates at current prices"
	],
	"skippedChats_other": [
		"{{count}} 个对话",
		"{{count}} chats"
	],
	"skippedMedia_other": [
		"{{count}} 条生成记录",
		"{{count}} generation records"
	],
	"skipped": [
		"另有 {{skipped}}未能读取。",
		" Could not read {{skipped}}."
	],
	"trendAria": [
		"{{label}}趋势；聚焦后用左右方向键查看每个时段",
		"{{label}} trend; focus and use left/right arrows to inspect each period"
	],
	"calendarAria": [
		"{{label}}每日活跃度日历，最近 53 周；聚焦后用方向键查看每一天",
		"Daily {{label}} activity over 53 weeks; focus and use arrow keys to inspect each day"
	],
	"seconds": [
		"{{seconds}} 秒",
		"{{seconds}} s"
	],
	"filterDimension": [
		"筛选{{dimension}}：{{label}}",
		"Filter {{dimension}}: {{label}}"
	],
	"requestCount_other": [
		"{{count}} 次请求",
		"{{count}} requests"
	],
	"turnCount_other": [
		"{{count}} 轮 Codex 对话",
		"{{count}} Codex turns"
	],
	"imageCount_other": [
		"{{count}} 张图片",
		"{{count}} images"
	],
	"videoCount_other": [
		"{{count}} 个视频",
		"{{count}} videos"
	],
	"incompleteTurns_other": [
		"{{count}} 轮 Codex 对话用量可能不完整，当前显示已记录的数据。",
		"Usage may be incomplete for {{count}} Codex turns. Showing recorded data."
	],
	"records_other": [
		"{{count}} 条记录",
		"{{count}} records"
	],
	"groups_other": [
		"{{count}} 组",
		"{{count}} groups"
	],
	"pagination": [
		"第 {{page}} / {{total}} 页 · {{from}}–{{to}}",
		"Page {{page}} / {{total}} · {{from}}–{{to}}"
	],
	"trendTitle": [
		"{{label}}趋势",
		"{{label}} trend"
	],
	"emptyTrend": [
		"所选范围内没有可绘制的{{label}}数据。",
		"No {{label}} data to plot in this range."
	],
	"calendarTitle": [
		"{{label}}活跃日历",
		"{{label}} activity calendar"
	],
	"groupTitle": [
		"按{{dimension}}汇总",
		"Grouped by {{dimension}}"
	],
	"account": [
		" · 账户{{account}}",
		" · Account {{account}}"
	],
	"turnDetails": [
		"消息详情（本轮用量 {{tokens}} tok）",
		"Message details (turn usage {{tokens}} tok)"
	],
	"copyModel": [
		"复制模型名 {{name}}",
		"Copy model name {{name}}"
	],
	"preciseCost": [
		"精确费用 {{cost}}（按 6 位原始值）",
		"Exact cost {{cost}} (six decimal places)"
	],
	"modelCopied": [
		"模型名已复制",
		"Model name copied"
	],
	"costCopied": [
		"费用已复制",
		"Cost copied"
	],
	"copyFailed": [
		"复制失败",
		"Copy failed"
	],
	"elapsed": [
		"耗时 {{duration}}{{separator}}",
		"Elapsed {{duration}}{{separator}}"
	],
	"steps_other": [
		"{{count}} 步",
		"{{count}} steps"
	],
	"metricDetails": [
		"{{label}}明细",
		"{{label}} details"
	],
	"viewMetric": [
		"查看{{label}}明细",
		"View {{label}} details"
	],
	"firstToken": [
		"首字 {{latency}}",
		"First token {{latency}}"
	],
	"tokenDescription": [
		"{{turn}}新增消耗 {{net}} tok = 非缓存输入（含写入）+ 完整输出（含思考）；总吞吐 {{total}} tok（{{steps}} 步往返）；非缓存输入 {{fresh}} tok。此数不是去重内容量或费用。走势为非缓存输入；已记录 {{turns}} 轮。",
		"{{turn}} usage: {{net}} tok = uncached input (including writes) + full output (including reasoning). Throughput: {{total}} tok across {{steps}} steps; uncached input: {{fresh}} tok. These are not deduplicated content or costs. The trend shows uncached input across {{turns}} recorded turns."
	],
	"contextUsed": [
		"当前占用 {{tokens}} tok",
		"Used {{tokens}} tok"
	],
	"contextLimit": [
		"窗口上限 {{tokens}} tok",
		"Limit {{tokens}} tok"
	],
	"cacheWrite": [
		"缓存创建 {{tokens}} tok",
		"Cache writes {{tokens}} tok"
	],
	"cacheRead": [
		"缓存读取 {{tokens}} tok",
		"Cache reads {{tokens}} tok"
	],
	"cachePreparing": [
		"已上报缓存写入 {{tokens}} tok，等待后续请求复用；当前尚无缓存读取。",
		"Reported {{tokens}} tok in cache writes, awaiting reuse by later requests. No cache reads yet."
	],
	"speedNote": [
		"首字均值覆盖 {{latencyTurns}} 轮；对话速度按 {{speedTurns}} 轮解码时间加权。未记录项显示 —。",
		"The first-token average covers {{latencyTurns}} turns. Chat speed is weighted by decoding time across {{speedTurns}} turns. Unrecorded values show —."
	],
	"usageNote": [
		"主读数为非缓存输入（含写入）+ 完整输出（含思考）。本轮 {{steps}} 步模型往返；总吞吐含重复发送的上下文与缓存读取。非缓存输入不是去重后的新增内容；缓存读取也可能计费，实际费用见缓存账单。",
		"The main reading is uncached input (including writes) plus full output (including reasoning), across {{steps}} model steps. Throughput includes repeated context and cache reads. Uncached input is not deduplicated new content. Cache reads may also incur charges; see cache costs."
	],
	"trendNote": [
		"走势为第 1 轮至当前轮的非缓存输入（含写入），按已上报请求累加；缺失轮次处断开，单轮显示光点。合计另含缓存读取与输出（含思考）。步数仅计可见请求；耗时覆盖 {{turns}} 轮，排除空闲。",
		"The trend sums reported uncached input, including writes, from the first turn onward. Gaps mark missing turns; a single turn appears as a dot. Totals also include cache reads and output with reasoning. Steps count visible requests only. Timing covers {{turns}} turns, excluding idle time. "
	],
	"toolRunning": [
		"{{name}}，执行中",
		"{{name}}, running"
	],
	"toolLog_other": [
		"航海日志 · {{count}} 项已入日志（{{failures}} 次失败）",
		"Voyage log · {{count}} entries ({{failures}} failed)"
	],
	"navigator": [
		"领航员，{{mood}}，右键更换",
		"Navigator, {{mood}}; right-click to change"
	],
	"voyageStatus": [
		"Skiff 航行台 · {{status}}",
		"Skiff Voyage · {{status}}"
	]
} as const;
export const detailsZh = translationColumn(entries, 0);
export const detailsEn = { commitCount_one: "{{count}} commit", ...translationColumn(entries, 1), ...{
	"matchingCommits_one": " · {{count}} match (lines hidden while searching)",
	"restored_one": "Restored {{count}} file to HEAD",
	"filesSelected_one": "{{count}} file selected",
	"pushConfirmation_one": "Commit the {{count}} selected file and push to the remote.",
	"addedLines_one": "{{count}} line added",
	"removedLines_one": "{{count}} line removed",
	"moreFiles_one": "Show {{count}} more file",
	"changedFiles_one": "{{label}} {{count}} file",
	"deletedFiles_one": "Deleted {{count}} file",
	"pages_one": "{{count}} web page",
	"pagesPreview_one": "{{preview}} · {{count}} web page",
	"pagesList_one": "{{preview}} · {{count}} web page",
	"toggleSources_one": "{{action}} sources, {{count}} web page",
	"sources_one": "Sources, {{count}} web page",
	"unpriced_one": "{{count}} unpriced request",
	"estimates_one": "{{count}} estimate at current prices",
	"skippedChats_one": "{{count}} chat",
	"skippedMedia_one": "{{count}} generation record",
	"requestCount_one": "{{count}} request",
	"turnCount_one": "{{count}} Codex turn",
	"imageCount_one": "{{count}} image",
	"videoCount_one": "{{count}} video",
	"incompleteTurns_one": "Usage may be incomplete for {{count}} Codex turn. Showing recorded data.",
	"records_one": "{{count}} record",
	"groups_one": "{{count}} group",
	"steps_one": "{{count}} step",
	"toolLog_one": "Voyage log · {{count}} entry ({{failures}} failed)"
} };
