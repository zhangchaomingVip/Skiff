import { translationColumn } from "./pairs.ts";

const entries = {
	"records": [
		"记录明细",
		"Records"
	],
	"byProject": [
		"按项目",
		"By project"
	],
	"byProvider": [
		"按提供商",
		"By provider"
	],
	"byModel": [
		"按模型",
		"By model"
	],
	"code": [
		"💻 代码工程",
		"💻 Code"
	],
	"design": [
		"🎨 设计生成",
		"🎨 Design"
	],
	"allActivity": [
		"🌐 全部汇总",
		"🌐 All activity"
	],
	"requests": [
		"请求",
		"Requests"
	],
	"codexTurns": [
		"Codex 轮次",
		"Codex turns"
	],
	"images": [
		"图片",
		"Images"
	],
	"videos": [
		"视频",
		"Videos"
	],
	"project": [
		"项目",
		"Project"
	],
	"provider": [
		"提供商",
		"Provider"
	],
	"model": [
		"模型",
		"Model"
	],
	"failed": [
		"失败",
		"Failed"
	],
	"stopped": [
		"已停止",
		"Stopped"
	],
	"lengthLimitReached": [
		"达到长度上限",
		"Length limit reached"
	],
	"toolCall": [
		"调用工具",
		"Tool call"
	],
	"completed": [
		"完成",
		"Completed"
	],
	"inProgress": [
		"未结束",
		"In progress"
	],
	"disconnected": [
		"连接中断",
		"Disconnected"
	],
	"requests2": [
		"次请求",
		"requests"
	],
	"codexTurns2": [
		"轮 Codex 对话",
		"Codex turns"
	],
	"images2": [
		"张图片",
		"images"
	],
	"videos2": [
		"个视频",
		"videos"
	],
	"imagesGenerated": [
		"生成图片",
		"Images generated"
	],
	"videosGenerated": [
		"生成视频",
		"Videos generated"
	],
	"generationCost": [
		"生成费用",
		"Generation cost"
	],
	"generationJobs": [
		"生成任务",
		"Generation jobs"
	],
	"piRequests": [
		"Pi 请求",
		"Pi requests"
	],
	"chatRequests": [
		"对话请求",
		"Chat requests"
	],
	"tokensUsed": [
		"消耗 Tokens",
		"Tokens used"
	],
	"knownCost": [
		"已知费用",
		"Known cost"
	],
	"cacheHitRate": [
		"缓存命中率",
		"Cache hit rate"
	],
	"noChatOrGenerationRecordsYet": [
		"暂无对话或生成记录。",
		"No chat or generation records yet."
	],
	"noImageOrVideoGenerationRecordsYet": [
		"还没有图片或视频生成记录。",
		"No image or video generation records yet."
	],
	"noChatRequestRecordsYet": [
		"还没有对话请求记录。",
		"No chat request records yet."
	],
	"noRecordsMatchTheseFilters": [
		"当前筛选没有记录。",
		"No records match these filters."
	],
	"chatStatistics": [
		"对话统计",
		"Chat statistics"
	],
	"refresh": [
		"刷新",
		"Refresh"
	],
	"statisticsView": [
		"统计模式",
		"Statistics view"
	],
	"dateRange": [
		"时间范围",
		"Date range"
	],
	"last7Days": [
		"最近 7 天",
		"Last 7 days"
	],
	"last30Days": [
		"最近 30 天",
		"Last 30 days"
	],
	"last90Days": [
		"最近 90 天",
		"Last 90 days"
	],
	"allTime": [
		"全部时间",
		"All time"
	],
	"allProjects": [
		"全部项目",
		"All projects"
	],
	"allProviders": [
		"全部提供商",
		"All providers"
	],
	"readingLocalRecords": [
		"正在读取本地记录…",
		"Reading local records…"
	],
	"couldNotReadChatStatistics": [
		"无法读取对话统计。",
		"Could not read chat statistics. "
	],
	"showingTheLastSuccessfullyLoadedData": [
		"正在显示上次成功加载的数据。",
		"Showing the last successfully loaded data. "
	],
	"clickRefreshToTryAgain": [
		"请点击刷新重试。",
		"Click Refresh to try again."
	],
	"statisticsOverview": [
		"统计概览",
		"Statistics overview"
	],
	"groupRecords": [
		"明细维度",
		"Group records"
	],
	"clearFilters": [
		"清除筛选",
		"Clear filters"
	],
	"statisticsRecordsTable": [
		"统计明细表格",
		"Statistics records table"
	],
	"previousPage": [
		"上一页",
		"Previous page"
	],
	"nextPage": [
		"下一页",
		"Next page"
	],
	"codexCountsOnlyTurnsStartedBySkiffAfterTracking": [
		"Codex 仅统计功能启用后由 Skiff 发起的轮次，历史不回补。轮次不等同于模型请求，费用暂未定价。",
		"Codex counts only turns started by Skiff after tracking was enabled. Earlier history is not imported. Turns differ from model requests; costs are not priced yet."
	],
	"generationRecordsCountSuccessfulLocalJobsOnlyExcludingImported": [
		"生成记录只计成功的任务，不含本地导入或失败任务。记录来自本机生成任务，不带 Tokens 或对话费用，也不合并不同币种。",
		"Generation records count successful local jobs only, excluding imported files and failed jobs. They have no token or chat costs. Different currencies are kept separate."
	],
	"requestCountsReflectModelResponsesSavedInTheLog": [
		"请求数以日志中保存的模型响应为准，含失败与中止，不等同于上游重试次数。Tokens 含新增输入、输出、缓存读写。费用不含未定价请求，不合并不同币种，也不是账单。",
		"Request counts reflect model responses saved in the log, including failures and cancellations, rather than upstream retries. Tokens include fresh input, output, and cache reads and writes. Costs exclude unpriced requests, keep currencies separate, and are not a bill."
	],
	"requestCountsReflectLoggedModelResponsesIncludingFailuresAnd": [
		"请求数以日志中保存的模型响应为准，含失败与中止，不等同于上游重试次数。Tokens 含新增输入、输出、缓存读写。费用不含未定价请求，不合并不同币种，也不是账单。生成记录只计成功的任务，不含本地导入或失败任务，也不计 Tokens 或费用。",
		"Request counts reflect logged model responses, including failures and cancellations, rather than upstream retries. Tokens include fresh input, output, and cache reads and writes. Costs exclude unpriced requests, keep currencies separate, and are not a bill. Generation records count successful jobs only, excluding imports and failures, and do not contribute tokens or costs."
	],
	"mon": [
		"周一",
		"Mon"
	],
	"wed": [
		"周三",
		"Wed"
	],
	"fri": [
		"周五",
		"Fri"
	],
	"sun": [
		"周日",
		"Sun"
	],
	"monthly": [
		"按月",
		"Monthly"
	],
	"daily": [
		"按天",
		"Daily"
	],
	"trendMetric": [
		"趋势指标",
		"Trend metric"
	],
	"calendarMetric": [
		"日历指标",
		"Calendar metric"
	],
	"less": [
		"少",
		"Less"
	],
	"more": [
		"多",
		"More"
	],
	"modelRequestsAndGenerationRecords": [
		"模型请求和生成记录",
		"Model requests and generation records"
	],
	"modelRequestRecords": [
		"模型请求记录",
		"Model request records"
	],
	"timeType": [
		"时间 / 类型",
		"Time / Type"
	],
	"timeStatus": [
		"时间 / 状态",
		"Time / Status"
	],
	"projectChat": [
		"项目 / 对话",
		"Project / Chat"
	],
	"providerModel": [
		"提供商 / 模型",
		"Provider / Model"
	],
	"freshInput": [
		"新增输入",
		"Fresh input"
	],
	"output": [
		"输出",
		"Output"
	],
	"cacheReadWrite": [
		"缓存读 / 写",
		"Cache read / write"
	],
	"cost": [
		"费用",
		"Cost"
	],
	"unknownTime": [
		"未知时间",
		"Unknown time"
	],
	"incompleteUsage": [
		"用量不完整",
		"Incomplete usage"
	],
	"unpriced": [
		"未定价",
		"Unpriced"
	],
	"estimatedAtCurrentPrices": [
		"按现价估算",
		"Estimated at current prices"
	],
	"imageAndVideoGenerationRecords": [
		"图片和视频生成记录",
		"Image and video generation records"
	],
	"service": [
		"服务",
		"Service"
	],
	"status": [
		"状态",
		"Status"
	],
	"completed2": [
		"已完成",
		"Completed"
	],
	"total": [
		"合计",
		"Total"
	],
	"unknownModel": [
		"未知模型",
		"Unknown model"
	],
	"unknownRelay": [
		"未知渠道",
		"Unknown relay"
	],
	"messageDetails": [
		"消息详情",
		"Message details"
	],
	"tokenUsageForThisTurn": [
		"本轮 Token 消耗明细",
		"Token usage for this turn"
	],
	"turnUsage": [
		"本轮用量",
		"Turn usage"
	],
	"notRecorded": [
		"未记录",
		"Not recorded"
	],
	"cacheHit": [
		"缓存命中",
		"Cache hit"
	],
	"relay": [
		"渠道",
		"Relay"
	],
	"modelName": [
		"模型名",
		"Model name"
	],
	"copyCost": [
		"复制费用",
		"Copy cost"
	],
	"showingTheLatestReadingWhileWaitingForThisTurn": [
		"暂显最近读数，等待当前指标更新",
		"Showing the latest reading while waiting for this turn to update"
	],
	"closeMetricDetails": [
		"关闭指标明细",
		"Close metric details"
	],
	"theCardShowsTheLatestReadingDetailsBelowShow": [
		"卡片暂显最近读数；以下为本轮数据，随上报更新。",
		"The card shows the latest reading. Details below show this turn and update as data arrives."
	],
	"totalThroughput": [
		"总吞吐",
		"Total throughput"
	],
	"includingCache": [
		"(含缓存)",
		"(including cache)"
	],
	"latestTurn": [
		"最近一轮",
		"Latest turn"
	],
	"thisTurn": [
		"本轮",
		"This turn"
	],
	"waitingForUsageData": [
		"等待用量上报",
		"Waiting for usage data"
	],
	"voyageDashboard": [
		"航行数据看板",
		"Voyage dashboard"
	],
	"inferenceSpeed": [
		"推理速率",
		"Inference speed"
	],
	"turnTiming": [
		"本轮耗时剖析",
		"Turn timing"
	],
	"modelTimeReasoningOutput": [
		"模型用时（思考 + 吐字）",
		"Model time (reasoning + output)"
	],
	"toolTime": [
		"工具调用用时",
		"Tool time"
	],
	"timeToFirstToken": [
		"本轮首字",
		"Time to first token"
	],
	"meanTimeToFirstToken": [
		"已记录轮次首字均值",
		"Mean time to first token"
	],
	"turnOutputSpeed": [
		"本轮输出速度",
		"Turn output speed"
	],
	"weightedChatOutputSpeed": [
		"对话加权输出速度",
		"Weighted chat output speed"
	],
	"turnPeakSpeed": [
		"本轮速率峰值",
		"Turn peak speed"
	],
	"speedMeasuresVisibleOutputOnlyExcludingReasoningAndTools": [
		"速度仅计可见回答，排除思考与工具耗时；",
		"Speed measures visible output only, excluding reasoning and tools. "
	],
	"currentlyEstimated": [
		"当前为估算。",
		"Currently estimated. "
	],
	"calibratedAgainstReportedUsage": [
		"已按用量校准。",
		"Calibrated against reported usage. "
	],
	"tokenUsage": [
		"Token 用量",
		"Token usage"
	],
	"turnProgressAndUsage": [
		"本轮进程与用量",
		"Turn progress and usage"
	],
	"uncachedInputIncludingWrites": [
		"非缓存输入（含写入）",
		"Uncached input (including writes)"
	],
	"chatTurnsAgentSteps": [
		"对话轮数 / Agent 步数",
		"Chat turns / Agent steps"
	],
	"reportedTotalSteps": [
		"用量已上报 / 总步数",
		"Reported / Total steps"
	],
	"totalToolCalls": [
		"工具调用总数",
		"Total tool calls"
	],
	"succeededFailedUnfinished": [
		"成功 / 失败 / 未完成",
		"Succeeded / Failed / Unfinished"
	],
	"turnElapsedTime": [
		"本轮运行耗时",
		"Turn elapsed time"
	],
	"inputChangeFromPreviousTurn": [
		"本轮较上轮新增输入",
		"Input change from previous turn"
	],
	"cacheReads": [
		"缓存读取",
		"Cache reads"
	],
	"outputIncludingReasoning": [
		"输出（含思考）",
		"Output (including reasoning)"
	],
	"reasoningPortion": [
		"其中思考",
		"Reasoning portion"
	],
	"totalTokens": [
		"Token 合计",
		"Total tokens"
	],
	"turnTimeAllocation": [
		"本轮时间分配",
		"Turn time allocation"
	],
	"modelTools": [
		"模型 / 工具",
		"Model / Tools"
	],
	"chatTotals": [
		"对话累计",
		"Chat totals"
	],
	"totalRunningTime": [
		"累计运行耗时",
		"Total running time"
	],
	"usageIsEstimatedWhileGeneratingAndCalibratedWhenComplete": [
		"生成中用量为估算，结束后校准。",
		"Usage is estimated while generating and calibrated when complete."
	],
	"usageIncludesReportedRequestsOnly": [
		"用量仅含已上报请求。",
		"Usage includes reported requests only."
	],
	"contextWindow": [
		"上下文窗口",
		"Context window"
	],
	"estimatedContextComposition": [
		"上下文构成估算",
		"Estimated context composition"
	],
	"currentContextWindow": [
		"当前上下文 / 窗口",
		"Current context / Window"
	],
	"systemPrompt": [
		"系统提示词",
		"System prompt"
	],
	"notReportedSeparately": [
		"未独立上报",
		"Not reported separately"
	],
	"toolDefinitions": [
		"工具定义",
		"Tool definitions"
	],
	"systemToolDefinitionsAndOtherOverhead": [
		"系统、工具定义等开销",
		"System, tool definitions, and other overhead"
	],
	"conversationTextIncludingReasoning": [
		"对话文本（含思考）",
		"Conversation text (including reasoning)"
	],
	"toolCallsAndResults": [
		"工具调用与结果",
		"Tool calls and results"
	],
	"source": [
		"来源：",
		"Source: "
	],
	"engineContextSnapshot": [
		"引擎上下文快照",
		"Engine context snapshot"
	],
	"latestModelRequest": [
		"最近模型请求",
		"Latest model request"
	],
	"claudeCliReport": [
		"Claude CLI 上报",
		"Claude CLI report"
	],
	"localTextEstimate": [
		"本地文本估算",
		"Local text estimate"
	],
	"noData": [
		"暂无数据",
		"No data"
	],
	"compositionIsEstimatedFromVisibleTextTheRestIs": [
		"。构成按可见文本估算，其余计入系统、工具定义等开销。",
		". Composition is estimated from visible text; the rest is counted as system and tool overhead. "
	],
	"scaledProportionallyToTheCurrentTotalAfterCompaction": [
		"压缩后按当前总量等比缩放。",
		"Scaled proportionally to the current total after compaction. "
	],
	"imagesAndOtherNontextContentMayBeCountedAs": [
		"图片等非文本内容可能计入开销。",
		"Images and other non-text content may be counted as overhead. "
	],
	"over80UsedConsiderStartingANewChat": [
		"已超过 80%，建议开启新话题。",
		"Over 80% used. Consider starting a new chat."
	],
	"cache": [
		"缓存",
		"Cache"
	],
	"preparing": [
		"写入准备",
		"Preparing"
	],
	"hit": [
		"命中",
		"hit"
	],
	"turnCacheCosts": [
		"本轮缓存账单",
		"Turn cache costs"
	],
	"totalInputIncludingCache": [
		"输入总量（含缓存）",
		"Total input (including cache)"
	],
	"cacheReadsReuse": [
		"缓存读取 / 复用",
		"Cache reads / Reuse"
	],
	"cacheWrites": [
		"缓存创建",
		"Cache writes"
	],
	"estimatedCost": [
		"预估费用",
		"Estimated cost"
	],
	"costSavings": [
		"费用节省",
		"Cost savings"
	],
	"totalChatCost": [
		"对话累计费用",
		"Total chat cost"
	],
	"chatCache": [
		"对话缓存",
		"Chat cache"
	],
	"totalCacheReads": [
		"累计缓存读取",
		"Total cache reads"
	],
	"overallHitRate": [
		"累计命中率",
		"Overall hit rate"
	],
	"totalCostSavings": [
		"累计费用节省",
		"Total cost savings"
	],
	"hitRateCacheReadsTotalInputSavingsCompareThe": [
		"。命中率 = 缓存读取 / 输入总量。节省对比缓存按原价计费的完整账单，含输出。",
		". Hit rate = cache reads / total input. Savings compare the full cost, including output, with cache charged at the original input price. "
	],
	"savingsAreUnavailableWithMissingPricesDuringGenerationOr": [
		"定价不全、生成中或多币种时不估算节省。",
		"Savings are unavailable with missing prices, during generation, or across multiple currencies."
	],
	"toolActivity": [
		"工具航迹",
		"Tool activity"
	],
	"activeTools": [
		"活动工具",
		"Active tools"
	],
	"completedToolLog": [
		"工具完成日志",
		"Completed tool log"
	],
	"onlyWebpGifAndPngAreSupported": [
		"仅支持 webp、gif 或 png",
		"Only WebP, GIF, and PNG are supported"
	],
	"couldNotReadThisImage": [
		"无法读取该图片",
		"Could not read this image"
	],
	"imageTooLargeChooseAnImageUnder1Mb": [
		"图片过大，请控制在 1MB 以内",
		"Image too large. Choose an image under 1 MB"
	],
	"navigatorChanged": [
		"领航员已更换",
		"Navigator changed"
	],
	"defaultNavigatorRestored": [
		"已恢复默认领航员",
		"Default navigator restored"
	],
	"theNavigatorWasSquashedAndIsStomping": [
		"领航员被捏扁了，正在跺脚",
		"The navigator was squashed and is stomping"
	],
	"still": [
		"静止",
		"Still"
	],
	"clickToInteractDoubleclickToSquashRightclickToChange": [
		"单击互动，双击捏扁，右键更换领航员",
		"Click to interact, double-click to squash, right-click to change the navigator"
	],
	"changeNavigator": [
		"更换领航员",
		"Change navigator"
	],
	"restoreDefaultNavigator": [
		"恢复默认领航员",
		"Restore default navigator"
	],
	"skiffVoyage": [
		"Skiff 航行台",
		"Skiff Voyage"
	],
	"collapseVoyage": [
		"收起航行台",
		"Collapse Voyage"
	],
	"navigatorStage": [
		"领航员环绕舞台",
		"Navigator stage"
	],
	"navigatorDeck": [
		"领航员甲板",
		"Navigator deck"
	],
	"resizeTheVoyagePanel": [
		"调整右侧航行台宽度",
		"Resize the Voyage panel"
	],
	"voyageDetails": [
		"航行台详情",
		"Voyage details"
	],
	"unassignedProject": [
		"未归属项目",
		"Unassigned project"
	],
	"unknownProvider": [
		"未知提供商",
		"Unknown provider"
	],
	"pricesNotConfigured": [
		"未配置单价",
		"Prices not configured"
	],
	"reportedDirectlyByTheCliCurrenciesAreTotaledSeparately": [
		"由 CLI 直接上报；不同币种分别累计，不做汇率换算",
		"Reported directly by the CLI; currencies are totaled separately without conversion"
	],
	"calculatedLocallyFromModelPricesCurrenciesAreTotaledSeparately": [
		"按模型单价本地计算；不同币种分别累计，不做汇率换算",
		"Calculated locally from model prices; currencies are totaled separately without conversion"
	],
	"noCostData": [
		"暂无费用数据",
		"No cost data"
	],
	"noPeakData": [
		"峰值暂无",
		"No peak data"
	],
	"idle": [
		"空闲",
		"Idle"
	],
	"waitingForResponse": [
		"等待响应",
		"Waiting for response"
	],
	"running": [
		"运行中",
		"Running"
	]
} as const;
export const telemetryContentZh = translationColumn(entries, 0);
export const telemetryContentEn = translationColumn(entries, 1);
