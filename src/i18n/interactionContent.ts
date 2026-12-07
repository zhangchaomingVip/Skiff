import { translationColumn } from "./pairs.ts";

const entries = {
	"enableImageInputInTheModelSettingsOrChoose": [
		"当前模型未启用图片输入，请在模型配置中确认视觉能力或切换模型。",
		"Enable image input in the model settings or choose a model that supports images."
	],
	"thisEngineDoesNotSupportImageAttachmentsRemoveThe": [
		"当前引擎暂不支持图片附件，请移除图片，或使用文本、Word 文件。",
		"This engine does not support image attachments. Remove the images or use text or Word files."
	],
	"chooseOneFileToReplaceTheMissingAttachment": [
		"请为需要重新添加的附件选择一个文件。",
		"Choose one file to replace the missing attachment."
	],
	"editingPromptSendingReplacesThisTurnAndAllFollowing": [
		"编辑提问 · 发送后替换本轮及后续消息",
		"Editing prompt · Sending replaces this turn and all following messages"
	],
	"cancelEditing": [
		"取消编辑",
		"Cancel editing"
	],
	"attachAgain": [
		"重新添加",
		"Attach again"
	],
	"remove": [
		"移除",
		"Remove"
	],
	"commands": [
		"命令面板",
		"Commands"
	],
	"fileReferences": [
		"文件引用",
		"File references"
	],
	"couldNotLoadCommandsReconnectAndTryAgain": [
		"无法读取命令列表，请重新连接后重试",
		"Could not load commands. Reconnect and try again."
	],
	"noMatchingCommands": [
		"暂无匹配命令",
		"No matching commands"
	],
	"enterAProjectrelativePathAndPressEnterToReference": [
		"输入项目相对路径，按 Enter 引用。",
		"Enter a project-relative path and press Enter to reference it."
	],
	"forExampleSrcapptsxUseToAttachExternalTextOr": [
		"例如 @src/App.tsx · 外部文件可通过 + 添加文本或 Word 文件。",
		"For example, @src/App.tsx. Use + to attach external text or Word files."
	],
	"describeATaskCommandsFilePath": [
		"描述任务… / 命令 · @文件路径",
		"Describe a task… / commands · @file path"
	],
	"describeATaskFilePath": [
		"描述任务… @文件路径",
		"Describe a task… @file path"
	],
	"chatMessage": [
		"对话消息",
		"Chat message"
	],
	"attachImagesTextOrWordFiles": [
		"添加图片、文本或 Word 文件",
		"Attach images, text or Word files"
	],
	"attachImagesUtf8TextOrWordDocxFilesBy": [
		"添加图片、UTF-8 文本或 Word（.docx）文件（支持拖放或粘贴）；Word 提取正文，单个最大 10 MiB",
		"Attach images, UTF-8 text or Word (.docx) files by dropping or pasting. Word imports body text; maximum 10 MiB per file."
	],
	"modelIsManagedByCodexConfiguration": [
		"模型由 Codex 配置控制",
		"Model is managed by Codex configuration"
	],
	"connecting": [
		"连接中",
		"Connecting"
	],
	"reading": [
		"读取中…",
		"Reading…"
	],
	"stopGenerating": [
		"停止生成",
		"Stop generating"
	],
	"stopGeneratingCtrlshiftbackspace": [
		"停止生成（Ctrl+Shift+Backspace）",
		"Stop generating (Ctrl+Shift+Backspace)"
	],
	"interrupt": [
		"插话",
		"Interrupt"
	],
	"sendToQueue": [
		"发送并排队",
		"Send to queue"
	],
	"sendMessage": [
		"发送消息",
		"Send message"
	],
	"attachTheMissingFilesAgainOrRemoveThemBefore": [
		"请重新添加或移除缺失附件后发送",
		"Attach the missing files again or remove them before sending"
	],
	"interruptTheCurrentTaskEnter": [
		"插话到当前任务（Enter）",
		"Interrupt the current task (Enter)"
	],
	"sendToQueueEnter": [
		"发送并排队（Enter）",
		"Send to queue (Enter)"
	],
	"sendMessageEnter": [
		"发送消息（Enter）",
		"Send message (Enter)"
	],
	"chooseAnOption": [
		"选择选项",
		"Choose an option"
	],
	"chooseOrEnterAnAnswer": [
		"请选择或填写",
		"Choose or enter an answer"
	],
	"extensionInput": [
		"扩展输入",
		"Extension input"
	],
	"extensionEditor": [
		"扩展编辑器",
		"Extension editor"
	],
	"reconnect": [
		"重新连接",
		"Reconnect"
	],
	"handleLater": [
		"稍后处理",
		"Handle later"
	],
	"cancel": [
		"取消",
		"Cancel"
	],
	"no": [
		"否",
		"No"
	],
	"yes": [
		"是",
		"Yes"
	],
	"submit": [
		"提交",
		"Submit"
	],
	"model": [
		"模型",
		"Model"
	],
	"theModelHasNotChangedWaitForTheCurrent": [
		"模型尚未切换，请等待当前操作结束或检查连接后重试。",
		"The model has not changed. Wait for the current operation or check the connection and retry."
	],
	"chooseModel": [
		"选择模型",
		"Choose model"
	],
	"chooseModelAndReasoningEffort": [
		"选择模型与推理强度",
		"Choose model and reasoning effort"
	],
	"searchClaudeModels": [
		"搜索 Claude 模型",
		"Search Claude models"
	],
	"searchClaudeModels2": [
		"搜索 Claude 模型…",
		"Search Claude models…"
	],
	"noMatchesPressEnterToTryThisModelId": [
		"没有匹配项；回车可尝试这个模型 ID",
		"No matches; press Enter to try this model ID"
	],
	"availableModels": [
		"可用模型",
		"Available models"
	],
	"claudeDefaultConfiguration": [
		"Claude 默认配置",
		"Claude default configuration"
	],
	"codexDefaultModel": [
		"Codex 默认模型",
		"Codex default model"
	],
	"defaultModel": [
		"默认模型",
		"Default model"
	],
	"useModelId": [
		"使用模型 ID：",
		"Use model ID:"
	],
	"theModelIdIsPassedDirectlyToClaudeAvailability": [
		"模型 ID 将原样传给 Claude；是否可用由当前账号或代理决定。",
		"The model ID is passed directly to Claude. Availability depends on your account or proxy."
	],
	"noModelSelectedChooseOneFromMoreModels": [
		"尚未选择模型，可从更多模型中选择。",
		"No model selected. Choose one from More models."
	],
	"noModelsAvailableCheckTheEngineConfigurationAndRetry": [
		"暂无可用模型，请检查引擎配置后重试。",
		"No models available. Check the engine configuration and retry."
	],
	"reasoning": [
		"思考",
		"Reasoning"
	],
	"reasoningEffort": [
		"推理等级",
		"Reasoning effort"
	],
	"changingTheModelOrReasoningEffortMayInvalidateThe": [
		"切换模型或思考程度可能使提示词缓存失效，增加 token 消耗。建议在新对话中切换。",
		"Changing the model or reasoning effort may invalidate the prompt cache and use more tokens. Consider switching in a new chat."
	],
	"youCanChangeTheModelAndReasoningEffortAfter": [
		"当前操作结束后可调整模型与思考程度。",
		"You can change the model and reasoning effort after this operation finishes."
	],
	"reloadCatalog": [
		"重试目录",
		"Reload catalog"
	],
	"moreModels": [
		"更多模型…",
		"More models…"
	],
	"switchModel": [
		"切换模型",
		"Switch model"
	],
	"earlierWorks": [
		"早期作品",
		"Earlier works"
	],
	"moveToChat": [
		"移到对话",
		"Move to chat"
	],
	"closeMoveToChat": [
		"关闭移到对话",
		"Close move to chat"
	],
	"chooseAChatForThisWorkTheOriginalFile": [
		"选择一个对话存放这件作品，原文件不会移动。",
		"Choose a chat for this work. The original file stays in place."
	],
	"destinationChat": [
		"目标对话",
		"Destination chat"
	],
	"confirmMoveToChat": [
		"确认移到对话",
		"Confirm move to chat"
	],
	"move": [
		"移动",
		"Move"
	],
	"chooseSourceFolder": [
		"选择源文件夹",
		"Choose source folder"
	],
	"createProject": [
		"创建项目",
		"Create project"
	],
	"close": [
		"关闭",
		"Close"
	],
	"projectName": [
		"项目名称",
		"Project name"
	],
	"sourceFolder": [
		"源文件夹",
		"Source folder"
	],
	"changeSourceFolder": [
		"更改源文件夹",
		"Change source folder"
	],
	"change": [
		"更改",
		"Change"
	],
	"addAFolderOnThisComputer": [
		"在此电脑上添加文件夹",
		"Add a folder on this computer"
	],
	"addSourceFolder": [
		"添加源文件夹",
		"Add source folder"
	],
	"add": [
		"添加",
		"Add"
	],
	"hiddenProjects": [
		"已移出的项目",
		"Hidden projects"
	],
	"chatHistoryAndLocalFilesWereRetainedRestoringReturns": [
		"移出时保留了对话记录和本地文件，恢复后回到原来的分组。",
		"Chat history and local files were retained. Restoring returns them to their original group."
	],
	"restore": [
		"恢复",
		"Restore"
	],
	"creating": [
		"正在创建…",
		"Creating…"
	],
	"hideSelectedAndCreateProject": [
		"移出并创建项目",
		"Hide selected and create project"
	],
	"chatHistoryAndLocalFilesWillBeRetainedAdd": [
		"对话记录和本地文件会保留，重新添加文件夹即可恢复。",
		"Chat history and local files will be retained. Add the folder again to restore them."
	],
	"organizeProjectList": [
		"整理项目列表",
		"Organize project list"
	],
	"hideSelectedProjects": [
		"移出所选项目",
		"Hide selected projects"
	],
	"filePreview": [
		"文件预览",
		"File preview"
	],
	"backToChat": [
		"返回对话",
		"Back to chat"
	],
	"openFiles": [
		"打开的文件",
		"Open files"
	],
	"exitFocus": [
		"退出专注",
		"Exit focus"
	],
	"previousDocument": [
		"上一文档",
		"Previous document"
	],
	"copyFilePath": [
		"复制文件路径",
		"Copy file path"
	],
	"copyFileName": [
		"复制文件名",
		"Copy file name"
	],
	"viewDiff": [
		"查看 Diff",
		"View diff"
	],
	"viewFile": [
		"查看文件",
		"View file"
	],
	"diffNeedsGit": [
		"当前项目未使用 Git，无法查看 Diff",
		"This project does not use Git, so diff is unavailable"
	],
	"loadingCodeReader": [
		"正在加载代码阅读器…",
		"Loading code reader…"
	],
	"loading": [
		"正在读取…",
		"Loading…"
	],
	"cannotPreviewThisFile": [
		"无法预览这个文件",
		"Cannot preview this file"
	],
	"retry": [
		"重试",
		"Retry"
	],
	"binaryContentCannotBePreviewedAsText": [
		"二进制内容无法以文本预览",
		"Binary content cannot be previewed as text"
	],
	"fileExceedsThePreviewSizeLimit": [
		"文件超过预览上限",
		"File exceeds the preview size limit"
	],
	"thisDocumentIsLargeAndMayTakeAWhileToRender": [
		"这篇文档较大，渲染可能需要一些时间",
		"This document is large and may take a while to render."
	],
	"renderOnDemandToAvoidDelaysWhenOpeningLarge": [
		"按需渲染可避免打开大型文档时卡顿",
		"Render on demand to avoid delays when opening large documents"
	],
	"renderAnyway": [
		"仍然渲染",
		"Render anyway"
	],
	"diffExceeds2MbOnlyTheFirstPartIs": [
		"Diff 超过 2 MB，仅显示前段内容",
		"Diff exceeds 2 MB; only the first part is shown"
	],
	"permanentlyDeleteProject": [
		"永久删除项目",
		"Permanently delete project"
	],
	"removeProject": [
		"移除项目",
		"Remove project"
	],
	"closeProjectRemoval": [
		"关闭移除项目",
		"Close project removal"
	],
	"permanentlyDelete": [
		"永久删除",
		"Permanently delete"
	],
	"hide": [
		"隐藏",
		"Hide"
	],
	"permanentlyDeleteRemovesTheProjectAndItsChatsIncluding": [
		"永久删除：移除项目及其对话，并删除会话目录中的对话文件，无法恢复。",
		"Permanently delete removes the project and its chats, including conversation files in the session directory. This cannot be undone."
	],
	"back": [
		"返回",
		"Back"
	],
	"confirmPermanentDeletion": [
		"确认永久删除",
		"Confirm permanent deletion"
	],
	"cancelProjectRemoval": [
		"取消移除项目",
		"Cancel project removal"
	],
	"hideProject": [
		"隐藏项目",
		"Hide project"
	],
	"minimal": [
		"极简",
		"Minimal"
	],
	"low": [
		"低",
		"Low"
	],
	"medium": [
		"标准",
		"Medium"
	],
	"high": [
		"高",
		"High"
	],
	"extraHigh": [
		"极高",
		"Extra high"
	],
	"maximum": [
		"最高",
		"Maximum"
	],
	"noReasoning": [
		"无推理",
		"No reasoning"
	],
	"wordBodyTextWithoutImagesOrFormatting": [
		"Word 正文（不含图片与排版）",
		"Word body text (without images or formatting)"
	],
	"attachmentContents": [
		"附件内容",
		"Attachment contents"
	],
	"copyAttachmentContents": [
		"复制附件内容",
		"Copy attachment contents"
	],
	"loadingChat": [
		"正在加载对话",
		"Loading chat"
	],
	"loadingChat2": [
		"正在加载对话…",
		"Loading chat…"
	],
	"dismissError": [
		"关闭错误提示",
		"Dismiss error"
	],
	"addOrEnableAProviderToStartChatting": [
		"暂无已启用的提供商，请添加或启用提供商。",
		"Add or enable a provider to start chatting."
	],
	"manageProviders": [
		"管理提供商…",
		"Manage providers…"
	],
	"noValidModelLoadedForThisChatTheEngine": [
		"当前对话未加载到有效模型，后台引擎可能未注册模型服务。",
		"No valid model loaded for this chat. The engine may not have registered the model service."
	],
	"review": [
		"处理",
		"Review"
	],
	"withdrawnInput": [
		"已撤回输入",
		"Withdrawn input"
	],
	"withdrawnTextWithoutImages": [
		"已撤回的文字（不含图片）",
		"Withdrawn text (without images)"
	],
	"copyWithdrawnText": [
		"复制撤回文字",
		"Copy withdrawn text"
	],
	"appendToDraft": [
		"追加到草稿",
		"Append to draft"
	],
	"continue": [
		"继续",
		"Continue"
	],
	"retrySaving": [
		"重试保存",
		"Retry saving"
	]
} as const;
export const interactionContentZh = translationColumn(entries, 0);
export const interactionContentEn = translationColumn(entries, 1);
