import { translationColumn } from "./pairs.ts";
const entries = {
	"starting": [
		"正在启动",
		"Starting"
	],
	"aiControl": [
		"AI 控制",
		"AI control"
	],
	"humanControl": [
		"人工控制",
		"Human control"
	],
	"takingOver": [
		"正在接管",
		"Taking over"
	],
	"returningControl": [
		"正在交还",
		"Returning control"
	],
	"stopping": [
		"正在停止",
		"Stopping"
	],
	"stopped": [
		"已停止",
		"Stopped"
	],
	"closing": [
		"正在关闭",
		"Closing"
	],
	"closed": [
		"已关闭",
		"Closed"
	],
	"browserDisconnected": [
		"浏览器已断开",
		"Browser disconnected"
	],
	"browserError": [
		"浏览器故障",
		"Browser error"
	],
	"newTab": [
		"新标签页",
		"New tab"
	],
	"idleSmoothSailing": [
		"待机 · 顺风巡航",
		"Idle · Smooth sailing"
	],
	"happySmoothSailing": [
		"开心 · 顺风巡航",
		"Happy · Smooth sailing"
	],
	"focusedProcessingData": [
		"专注 · 吞噬数据",
		"Focused · Processing data"
	],
	"nappingWaitingForAResponse": [
		"打盹 · 等待响应",
		"Napping · Waiting for a response"
	],
	"angryNeedsSupplies": [
		"生气 · 急需补给",
		"Angry · Needs supplies"
	],
	"running": [
		"执行中",
		"Running"
	],
	"completed": [
		"已完成",
		"Completed"
	],
	"failed": [
		"失败",
		"Failed"
	],
	"timedOut": [
		"超时",
		"Timed out"
	],
	"aborted": [
		"已中止",
		"Aborted"
	],
	"missingResult": [
		"缺少结果",
		"Missing result"
	],
	"thisTurnEndedWithoutAToolResult": [
		"本轮已结束，未收到工具结果",
		"This turn ended without a tool result"
	],
	"claudeIsNotConnected": [
		"Claude 未连接",
		"Claude is not connected"
	],
	"theClaudeOperationTimedOutTheOutcomeIs": [
		"Claude 操作超时，结果不明，请重新连接核对。",
		"The Claude operation timed out. The outcome is unknown; reconnect to check."
	],
	"couldNotWriteToClaudeReconnect": [
		"Claude 写入失败，请重新连接。",
		"Could not write to Claude. Reconnect."
	],
	"claudeDisconnected": [
		"Claude 连接已断开。",
		"Claude disconnected."
	],
	"codexIsNotConnected": [
		"Codex 未连接",
		"Codex is not connected"
	],
	"theCodexWriteOutcomeIsUnknownReconnectTo": [
		"Codex 写入结果不明，请重连核对",
		"The Codex write outcome is unknown. Reconnect to check"
	],
	"codexDisconnected": [
		"Codex 连接已断开",
		"Codex disconnected"
	],
	"codexRequestFailed": [
		"Codex 请求失败",
		"Codex request failed"
	],
	"codexConnectionClosed": [
		"Codex 连接已关闭",
		"Codex connection closed"
	],
	"enterAUrlOrSearchTerm": [
		"请输入网址或搜索词",
		"Enter a URL or search term"
	],
	"enterAValidUrl": [
		"请输入有效的网址",
		"Enter a valid URL"
	],
	"onlyHttphttpsUrlsWithoutCredentialsAreSupported": [
		"只支持不含凭据的 http/https 网址",
		"Only HTTP/HTTPS URLs without credentials are supported"
	],
	"urlIsTooLong": [
		"网址过长",
		"URL is too long"
	],
	"couldNotResumeSendTheTaskAgainIn": [
		"未能启动续跑，请在对话中重新发送任务",
		"Could not resume. Send the task again in the chat"
	],
	"theBrowserInstanceChangedRefreshItsStatus": [
		"浏览器实例已改变，请重新读取状态",
		"The browser instance changed. Refresh its status"
	],
	"couldNotHandTheCurrentPageToAi": [
		"未能把当前页面交给 AI，请稍后重试",
		"Could not hand the current page to AI. Try again later"
	],
	"browserStatusBelongsToADifferentChatReconnect": [
		"浏览器状态归属不匹配，请重新连接",
		"Browser status belongs to a different chat. Reconnect"
	],
	"couldNotConfirmDeliveryOfYourInputReconnect": [
		"无法确认人工输入已送达，请重新连接画面或停止浏览器",
		"Could not confirm delivery of your input. Reconnect the view or stop the browser"
	],
	"couldNotReadThisFileChooseItAgain": [
		"无法读取这个文件，请重新选择",
		"Could not read this file. Choose it again"
	],
	"chatClosed": [
		"对话已关闭",
		"Chat closed"
	],
	"codexHistoryPaginationRepeatedACursor": [
		"Codex 历史分页游标重复",
		"Codex history pagination repeated a cursor"
	],
	"codexMessagePaginationRepeatedACursor": [
		"Codex 消息分页游标重复",
		"Codex message pagination repeated a cursor"
	],
	"theProjectWasRemovedFromTheListAdd": [
		"项目已移出列表，请重新添加后查看 Diff",
		"The project was removed from the list. Add it again to view the diff"
	],
	"theCurrentTurnHasEndedOrIsNot": [
		"当前轮次已结束或尚未就绪，插话未发送。输入已保留，请核对后再次发送。",
		"The current turn has ended or is not ready. The steering message was not sent. Your input was retained; check and send again."
	],
	"codexDefaultModel": [
		"Codex 默认模型",
		"Codex default model"
	],
	"invalidCodexModelCatalogFormat": [
		"Codex 模型目录格式无效",
		"Invalid Codex model catalog format"
	],
	"codexModelCatalogPaginationRepeatedACursorTry": [
		"Codex 模型目录分页游标重复，请重试",
		"Codex model catalog pagination repeated a cursor. Try again"
	],
	"couldNotReadTheReferenceImageChooseIt": [
		"无法读取参考图，请重新选择。",
		"Could not read the reference image. Choose it again."
	],
	"theReferenceImageIsEmptyOrExceeds20": [
		"参考图为空或超过 20 MB。",
		"The reference image is empty or exceeds 20 MB."
	],
	"couldNotDecodeTheReferenceImageChooseA": [
		"参考图无法解码，请选择有效图片。",
		"Could not decode the reference image. Choose a valid image."
	],
	"referenceImagesMustBeAtMost16Megapixels": [
		"参考图须不超过 1600 万像素，单边不超过 8192 像素。",
		"Reference images must be at most 16 megapixels and 8192 pixels on either side."
	],
	"couldNotReadTheReferenceImage": [
		"无法读取参考图。",
		"Could not read the reference image."
	],
	"couldNotConvertTheReferenceImage": [
		"无法转换参考图。",
		"Could not convert the reference image."
	],
	"theConvertedReferenceImageExceeds20MbUse": [
		"参考图转换后超过 20 MB，请使用较小图片。",
		"The converted reference image exceeds 20 MB. Use a smaller image."
	],
	"failedToReadTheReferenceImage": [
		"读取参考图失败。",
		"Failed to read the reference image."
	],
	"chooseAPngJpgWebpOrGifImage": [
		"请选择 PNG、JPG、WebP 或 GIF 图片。",
		"Choose a PNG, JPG, WebP, or GIF image."
	],
	"chooseAnMp4WebmMovOrOggVideo": [
		"请选择 MP4、WebM、MOV 或 Ogg 视频。",
		"Choose an MP4, WebM, MOV, or Ogg video."
	],
	"thisFileIsEmptyChooseAnotherFile": [
		"这个文件是空的，请重新选择。",
		"This file is empty. Choose another file."
	],
	"couldNotSaveTheChatRecordTryAgain": [
		"无法保存对话记录，请重试。",
		"Could not save the chat record. Try again."
	],
	"checkingGenerationJobStatus": [
		"正在确认生成任务状态",
		"Checking generation job status"
	],
	"generationJobStatusIsTemporarilyUnavailable": [
		"暂时无法确认生成任务状态",
		"Generation job status is temporarily unavailable"
	],
	"submittingImage": [
		"正在提交图片",
		"Submitting image"
	],
	"submittingVideo": [
		"正在提交视频",
		"Submitting video"
	],
	"imageGenerationOrSavingIsInProgress": [
		"图片正在生成或保存",
		"Image generation or saving is in progress"
	],
	"saveTheWorkToTheDesignAssetLibrary": [
		"请先将作品保存到设计资产库。",
		"Save the work to the design asset library first."
	],
	"draftStorageIsUnavailable": [
		"草稿存储不可用",
		"Draft storage is unavailable"
	],
	"draftStorageIsBlockedByAnotherWindowClose": [
		"草稿存储被其他窗口占用，请关闭旧窗口后重试",
		"Draft storage is blocked by another window. Close the older window and try again"
	],
	"couldNotReadTheFirstframeReferenceChooseIt": [
		"无法读取首帧参考图，请重新选择。",
		"Could not read the first-frame reference. Choose it again."
	],
	"theFirstframeReferenceIsEmptyChooseItAgain": [
		"首帧参考图为空，请重新选择。",
		"The first-frame reference is empty. Choose it again."
	],
	"theReferenceImageHasInvalidDimensionsOrToo": [
		"参考图像素过大或无效。",
		"The reference image has invalid dimensions or too many pixels."
	],
	"couldNotPrepareTheReferenceImage": [
		"无法预处理参考图。",
		"Could not prepare the reference image."
	],
	"theReferenceImageIsStillTooLargeAfter": [
		"参考图压缩后仍过大，请换一张较小的图片。",
		"The reference image is still too large after compression. Choose a smaller image."
	],
	"onlyPngJpegWebpAndGifImagesAre": [
		"仅支持 PNG、JPEG、WebP、GIF 图片。",
		"Only PNG, JPEG, WebP, and GIF images are supported."
	],
	"imagesMustBeNonemptyAndNoLargerThan": [
		"图片不能为空，且每张不能超过 5 MiB。",
		"Images must be nonempty and no larger than 5 MiB each."
	],
	"extensionRequest": [
		"扩展请求",
		"Extension request"
	],
	"outputLengthLimitReached": [
		"输出已达长度上限",
		"Output length limit reached"
	],
	"stoppedManually": [
		"已手动停止",
		"Stopped manually"
	],
	"runFailed": [
		"运行失败",
		"Run failed"
	],
	"theReplyWriteOutcomeIsUnknownItWill": [
		"回包写入结果不明，为避免重复操作不会重发。请重连以恢复交互。",
		"The reply write outcome is unknown. It will not be resent to avoid duplicate actions. Reconnect to restore interaction."
	],
	"theWaitTimedOutTheDefaultValueWill": [
		"等待已超时，将按默认值处理",
		"The wait timed out. The default value will be used"
	],
	"textFilesMustBeNonemptyAndNoLarger": [
		"文本文件不能为空，且每个不能超过 512 KiB。",
		"Text files must be nonempty and no larger than 512 KiB each."
	],
	"codexReportedPermissionsThatDoNotMatchThe": [
		"Codex 返回的权限与所选模式不一致，未确认切换，请重新连接核对。",
		"Codex reported permissions that do not match the selected mode. The change is unconfirmed; reconnect to check."
	],
	"codexRequestedAnUnsupportedInteractionTheEngineHas": [
		"Codex 请求了暂不支持的交互，已告知引擎。",
		"Codex requested an unsupported interaction. The engine has been notified."
	],
	"codexDidNotReturnAValidChatId": [
		"Codex 未返回有效的对话标识",
		"Codex did not return a valid chat ID"
	],
	"imageAttachmentsAreNotYetSupportedInCodex": [
		"Codex 对话暂不支持图片附件",
		"Image attachments are not yet supported in Codex chats"
	],
	"steeringMessageSubmittedCodexWillProcessItIn": [
		"插话已提交，Codex 将在当前任务中处理。",
		"Steering message submitted. Codex will process it in the current task."
	],
	"noCodexTurnIdHasArrivedReconnectTo": [
		"尚未收到 Codex 轮次标识，请重连核对停止结果",
		"No Codex turn ID has arrived. Reconnect to check whether the turn stopped"
	],
	"theReplyOutcomeIsUnknownReconnectToCheck": [
		"回复结果不明，请重新连接核对。",
		"The reply outcome is unknown. Reconnect to check."
	],
	"claudeConnectionFailed": [
		"Claude 连接失败",
		"Claude connection failed"
	],
	"couldNotLocateTheCurrentChatBranch": [
		"无法定位当前对话分支。",
		"Could not locate the current chat branch."
	],
	"chatHistoryChangedReloadBeforeContinuing": [
		"对话历史已变化，请重新载入后再操作。",
		"Chat history changed. Reload before continuing."
	],
	"draftStorageCouldNotBeReadYourCurrent": [
		"草稿存储无法读取，当前输入仍可使用；请保留需要的内容。",
		"Draft storage could not be read. Your current input remains usable; keep a copy of anything you need."
	],
	"theProjectPathChangedThePreviousDraftWas": [
		"项目路径已变化，旧草稿未自动应用。",
		"The project path changed. The previous draft was not applied automatically."
	],
	"theDraftCouldNotBeSavedRetrySaving": [
		"本次草稿未能持久化，请重试保存；当前内容仍可使用，刷新或关闭后可能丢失。",
		"The draft could not be saved. Retry saving; current content remains usable but may be lost on refresh or close."
	],
	"previousInputRestored": [
		"已恢复上次输入",
		"Previous input restored"
	],
	"aBackgroundExtensionCancelledTheChatSwitchThe": [
		"后台扩展取消了对话切换，未载入该对话。",
		"A background extension cancelled the chat switch. The chat was not loaded."
	],
	"theChatBranchChangedEditAndResendWas": [
		"对话分支已变化，未执行编辑重发。",
		"The chat branch changed. Edit and resend was not performed."
	],
	"aBackgroundExtensionCancelledTheMessageOperation": [
		"后台扩展取消了消息操作。",
		"A background extension cancelled the message operation."
	],
	"inputWasHandledByAnExtension": [
		"输入已由扩展处理。",
		"Input was handled by an extension."
	],
	"queuedMessagesChangedTheCurrentServerQueueWas": [
		"排队消息已经变化，已保留服务端当前队列，请重试。",
		"Queued messages changed. The current server queue was retained. Try again."
	],
	"theEngineHasNotConfirmedItStoppedReconnect": [
		"尚未确认引擎已停止，请重新连接后再试",
		"The engine has not confirmed it stopped. Reconnect and try again"
	],
	"couldNotConfirmTheQueueWasClearedStill": [
		"未能确认队列已清空，仍将尝试中止运行。",
		"Could not confirm the queue was cleared. Still attempting to stop the run."
	],
	"theRunHasNotConfirmedCompletionTryAgain": [
		"尚未确认运行收束，请稍后再试。",
		"The run has not confirmed completion. Try again later."
	],
	"couldNotConfirmTheQueueWasClearedThis": [
		"未能确认队列已清空；本次停止未获完整确认。",
		"Could not confirm the queue was cleared. This stop was not fully confirmed."
	],
	"couldNotConfirmTheEngineAndQueueStopped": [
		"未能确认引擎运行与队列已停止，请重试停止",
		"Could not confirm the engine and queue stopped. Try stopping again"
	],
	"loadingModelConfiguration": [
		"正在加载模型配置",
		"Loading model configuration"
	],
	"modelConfigurationFailedToLoadReloadTheConfiguration": [
		"模型配置加载失败，请重新读取配置",
		"Model configuration failed to load. Reload the configuration"
	],
	"selectAProviderAndModelFirst": [
		"请先选择供应商和模型",
		"Select a provider and model first"
	],
	"theSelectedProviderOrModelWasDeletedSelect": [
		"所选供应商或模型已删除，请重新选择",
		"The selected provider or model was deleted. Select another"
	],
	"theProviderIsDisabledEnableItOrSelect": [
		"供应商已停用，请启用或重新选择",
		"The provider is disabled. Enable it or select another"
	],
	"theModelIsDisabledEnableItOrSelect": [
		"模型已停用，请启用或重新选择",
		"The model is disabled. Enable it or select another"
	],
	"theSelectedModelIsUnavailableCheckItsConfiguration": [
		"所选模型不可用，请检查模型配置或重新选择",
		"The selected model is unavailable. Check its configuration or select another"
	],
	"theModelIsNotReadySelectItAgain": [
		"模型尚未就绪，请重新选择或重新连接",
		"The model is not ready. Select it again or reconnect"
	],
	"theModelIsSyncingSendAgainShortly": [
		"模型正在同步，请稍后发送",
		"The model is syncing. Send again shortly"
	],
	"theCurrentModelDoesNotSupportImagesSelect": [
		"当前模型不支持图片输入，请重新选择模型",
		"The current model does not support images. Select another model"
	],
	"missingClaudeChatReference": [
		"Claude 对话引用缺失",
		"Missing Claude chat reference"
	],
	"missingCodexChatReference": [
		"Codex 对话引用缺失",
		"Missing Codex chat reference"
	],
	"theChatFileChangedSearchAgain": [
		"对话文件已变化，请重新搜索。",
		"The chat file changed. Search again."
	],
	"theHistoryBranchOrFileChangedSearchAgain": [
		"历史分支或文件已变化，请重新搜索后定位。",
		"The history branch or file changed. Search again to locate the message."
	],
	"theMatchingMessageCouldNotBeUniquelyLocated": [
		"命中消息无法唯一定位，请重新搜索。",
		"The matching message could not be uniquely located. Search again."
	],
	"historyCouldNotBeRereadAndNoApproximate": [
		"历史无法重新读取，未定位到任何近似消息。请重试搜索。",
		"History could not be reread and no approximate message was selected. Search again."
	],
	"thisChatHasNotLoadedTheWebSearch": [
		"当前对话尚未加载联网搜索扩展，请在设置中安装或重新加载。",
		"This chat has not loaded the web search extension. Install it in Settings or reload."
	],
	"couldNotSaveTheChatIndexThisChat": [
		"无法保存对话索引。关闭应用后可能无法从侧栏找回本次对话。",
		"Could not save the chat index. This chat may not appear in the sidebar after closing the app."
	],
	"claudeTool": [
		"Claude 工具",
		"Claude tool"
	],
	"followClaudeConfiguration": [
		"跟随 Claude 配置",
		"Follow Claude configuration"
	],
	"claudeNeedsMoreInformation": [
		"Claude 需要补充信息",
		"Claude needs more information"
	],
	"claudeExecutionFailedCheckAuthenticationModelOrService": [
		"Claude 执行失败，请检查认证、模型或服务配置。",
		"Claude execution failed. Check authentication, model, or service settings."
	],
	"codexTool": [
		"Codex 工具",
		"Codex tool"
	],
	"couldNotSaveCodexUsageStatisticsForThis": [
		"Codex 用量保存失败，本轮统计可能不完整。",
		"Could not save Codex usage. Statistics for this turn may be incomplete."
	],
	"codexDisconnectedReconnect": [
		"Codex 连接已断开，请重新连接。",
		"Codex disconnected. Reconnect."
	],
	"codexExecutionFailed": [
		"Codex 执行失败",
		"Codex execution failed"
	],
	"codexRequestsCommandExecution": [
		"Codex 请求执行命令",
		"Codex requests command execution"
	],
	"codexRequestsFileChanges": [
		"Codex 请求修改文件",
		"Codex requests file changes"
	],
	"codexRequestsPermissionsThisTurnOnly": [
		"Codex 请求权限（仅本轮）",
		"Codex requests permissions (this turn only)"
	],
	"codexNeedsMoreInformation": [
		"Codex 需要补充信息",
		"Codex needs more information"
	],
	"modelIdIsMissingOrInvalid": [
		"模型 ID 缺失或无效",
		"Model ID is missing or invalid"
	],
	"noRecognizablePrice": [
		"缺少可识别的单价",
		"No recognizable price"
	],
	"duplicateOfAnEarlierRowIgnored": [
		"与前面行重复，已忽略",
		"Duplicate of an earlier row; ignored"
	],
	"idFormatted": [
		"ID 已格式化",
		"ID formatted"
	],
	"deprecated": [
		"已弃用",
		"Deprecated"
	],
	"officialPrice": [
		"官方牌价",
		"Official price"
	],
	"alreadyUpToDate": [
		"已是最新，无需更新",
		"Already up to date"
	],
	"localCommitsAreAheadOfTheRemoteNo": [
		"本地提交领先远程，无需拉取；本地提交已保留",
		"Local commits are ahead of the remote. No pull needed; local commits were retained"
	],
	"localAndRemoteBranchesHaveDivergedRemoteHistory": [
		"本地与远程已分叉，无法直接更新。远程记录已刷新，请在 IDE 或命令行处理合并；Skiff 未合并或改写本地提交",
		"Local and remote branches have diverged. Remote history was refreshed. Merge using your IDE or command line; Skiff did not merge or rewrite local commits"
	]
} as const;
export const runtimeContentZh = translationColumn(entries, 0);
export const runtimeContentEn = translationColumn(entries, 1);
