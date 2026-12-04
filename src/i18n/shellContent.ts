import { translationColumn } from "./pairs.ts";

const entries = {
	"newName": [
		"新名称",
		"New name"
	],
	"bulkActionsAreUnavailableWhileAChatIsRunning": [
		"有对话正在生成或等待确认，暂时无法批量操作",
		"Bulk actions are unavailable while a chat is running or awaiting confirmation"
	],
	"deselect": [
		"取消选择",
		"Deselect"
	],
	"select": [
		"选择",
		"Select"
	],
	"draft": [
		"草稿",
		"Draft"
	],
	"pinned": [
		"已固定",
		"Pinned"
	],
	"unpin": [
		"取消固定",
		"Unpin"
	],
	"pin": [
		"固定",
		"Pin"
	],
	"pinToTop": [
		"固定到顶部",
		"Pin to top"
	],
	"archiveChat": [
		"归档对话",
		"Archive chat"
	],
	"projectsAndChats": [
		"项目与对话导航",
		"Projects and chats"
	],
	"permanentlyDeleteChat": [
		"永久删除对话",
		"Permanently delete chat"
	],
	"deleteChat": [
		"删除对话",
		"Delete chat"
	],
	"theConversationFileWillBePermanentlyDeletedFromThe": [
		"将直接删除会话目录中的对话文件，无法恢复。",
		"The conversation file will be permanently deleted from the session directory."
	],
	"thisChatHasNoSessionFileOnlyItsSidebar": [
		"该对话还没有会话文件，只会移除侧栏索引。",
		"This chat has no session file. Only its sidebar entry will be removed."
	],
	"deleteSelectedChats": [
		"批量删除对话",
		"Delete selected chats"
	],
	"delete": [
		"删除",
		"Delete"
	],
	"closeBulkDeletionConfirmation": [
		"关闭批量删除确认",
		"Close bulk deletion confirmation"
	],
	"removeFromSidebarDeletesTheIndexAndDedicatedBrowser": [
		"从侧栏移除：删除侧栏索引及专用浏览器登录数据，会话文件保留。永久删除：同时删除 pi 对话文件，无法恢复。Codex 对话仅移除 Skiff 索引，其历史仍会保留。",
		"Remove from sidebar deletes the index and dedicated browser login data while keeping session files. Permanently delete also deletes pi session files and cannot be undone. Codex history is retained; only its Skiff index is removed."
	],
	"cancelBulkDeletion": [
		"取消批量删除",
		"Cancel bulk deletion"
	],
	"cancel": [
		"取消",
		"Cancel"
	],
	"removeSelectedChatsFromSidebar": [
		"从侧栏移除所选对话",
		"Remove selected chats from sidebar"
	],
	"removeFromSidebar": [
		"从侧栏移除",
		"Remove from sidebar"
	],
	"permanentlyDeleteSelectedChats": [
		"永久删除所选对话",
		"Permanently delete selected chats"
	],
	"permanentlyDelete": [
		"永久删除",
		"Permanently delete"
	],
	"message": [
		"消息",
		"Message"
	],
	"searchProjectsAndChats": [
		"搜索项目与对话",
		"Search projects and chats"
	],
	"newChat": [
		"新对话",
		"New chat"
	],
	"closeSearch": [
		"关闭搜索",
		"Close search"
	],
	"chatSearchResults": [
		"对话搜索结果",
		"Chat search results"
	],
	"titleMatches": [
		"标题命中",
		"Title matches"
	],
	"noTitleMatches": [
		"无标题命中",
		"No title matches"
	],
	"contentMatches": [
		"正文命中",
		"Content matches"
	],
	"waitingToSearch": [
		"等待搜索…",
		"Waiting to search…"
	],
	"noContentMatches": [
		"无正文命中",
		"No content matches"
	],
	"collapseProjects": [
		"收起项目",
		"Collapse projects"
	],
	"expandProjects": [
		"展开项目",
		"Expand projects"
	],
	"projects": [
		"项目",
		"Projects"
	],
	"selectMultipleChats": [
		"批量选择对话",
		"Select multiple chats"
	],
	"addProject": [
		"添加项目",
		"Add project"
	],
	"projectList": [
		"项目列表",
		"Project list"
	],
	"collapse": [
		"收起",
		"Collapse"
	],
	"deselectAll": [
		"取消全选",
		"Deselect all"
	],
	"selectAll": [
		"全选",
		"Select all"
	],
	"noChatsYet": [
		"还没有对话",
		"No chats yet"
	],
	"recentChats": [
		"最近对话",
		"Recent chats"
	],
	"collapseRecentChats": [
		"收起最近",
		"Collapse recent chats"
	],
	"expandRecentChats": [
		"展开最近",
		"Expand recent chats"
	],
	"recent": [
		"最近",
		"Recent"
	],
	"manageSelectedChats": [
		"批量管理对话",
		"Manage selected chats"
	],
	"exitSelection": [
		"退出批量选择",
		"Exit selection"
	],
	"archive": [
		"归档",
		"Archive"
	],
	"open": [
		"打开",
		"Open"
	],
	"rename": [
		"重命名",
		"Rename"
	],
	"renameProject": [
		"重命名项目",
		"Rename project"
	],
	"keepAtLeastOneProject": [
		"至少保留一个项目",
		"Keep at least one project"
	],
	"removeProject": [
		"移除项目",
		"Remove project"
	],
	"archivedChatContent": [
		"已归档对话内容",
		"Archived chat content"
	],
	"searchArchivedChatsAndProjects": [
		"搜索已归档对话和项目",
		"Search archived chats and projects"
	],
	"searchTitlesOrProjects": [
		"搜索标题或项目",
		"Search titles or projects"
	],
	"archivedChatList": [
		"已归档对话列表",
		"Archived chat list"
	],
	"unknownProject": [
		"未知项目",
		"Unknown project"
	],
	"view": [
		"查看",
		"View"
	],
	"chatIsRunningOrAwaitingConfirmation": [
		"对话正在运行或等待确认",
		"Chat is running or awaiting confirmation"
	],
	"restore": [
		"恢复",
		"Restore"
	],
	"deleteIndexEntry": [
		"删除索引记录",
		"Delete index entry"
	],
	"noMatchingArchivedChats": [
		"没有匹配的已归档对话",
		"No matching archived chats"
	],
	"noArchivedChats": [
		"没有已归档对话",
		"No archived chats"
	],
	"deleteArchiveEntry": [
		"删除归档记录",
		"Delete archive entry"
	],
	"closeArchivePreview": [
		"关闭归档预览",
		"Close archive preview"
	],
	"restoreAndContinue": [
		"恢复并继续",
		"Restore and continue"
	],
	"loadingArchivedChat": [
		"正在读取已归档对话…",
		"Loading archived chat…"
	],
	"retry": [
		"重试",
		"Retry"
	],
	"theArchiveEntryHasNoSessionFile": [
		"归档记录缺少会话文件。",
		"The archive entry has no session file."
	],
	"closeChatNaming": [
		"关闭对话命名",
		"Close chat naming"
	],
	"giveThisChatARecognizableNameItsWorksWill": [
		"给这个对话起个好认的名字，里面的作品不受影响。",
		"Give this chat a recognizable name. Its works will stay as they are."
	],
	"chatName": [
		"对话名称",
		"Chat name"
	],
	"forExampleSummerShortFilm": [
		"例如：夏日短片",
		"For example: Summer short film"
	],
	"backToArchivedChats": [
		"返回已归档对话",
		"Back to archived chats"
	],
	"restoreChat": [
		"恢复对话",
		"Restore chat"
	],
	"archivedChats": [
		"已归档对话",
		"Archived chats"
	],
	"searchArchivedChats": [
		"搜索已归档对话",
		"Search archived chats"
	],
	"searchChatTitles": [
		"搜索对话标题",
		"Search chat titles"
	],
	"earlierWorks": [
		"早期作品",
		"Earlier works"
	],
	"designNavigation": [
		"Design 导航",
		"Design navigation"
	],
	"create": [
		"创作",
		"Create"
	],
	"browseFilterAndOrganizeAllWorksInAGrid": [
		"按网格浏览、筛选和整理全部作品",
		"Browse, filter and organize all works in a grid"
	],
	"assetLibrary": [
		"资产库",
		"Asset library"
	],
	"chats": [
		"对话",
		"Chats"
	],
	"more": [
		"更多",
		"More"
	],
	"sendTheFirstPromptInANewChatTo": [
		"在新对话里发送第一条描述，对话会出现在这里",
		"Send the first prompt in a new chat to see it here"
	],
	"renameChat": [
		"重命名对话",
		"Rename chat"
	],
	"saveName": [
		"保存名称",
		"Save name"
	],
	"gitProject": [
		"Git 项目",
		"Git project"
	],
	"localProject": [
		"本地项目",
		"Local project"
	],
	"fileWorkspace": [
		"文件工作区",
		"File workspace"
	],
	"viewChanges": [
		"查看变更对比",
		"View changes"
	],
	"openAFile": [
		"打开一个文件",
		"Open a file"
	],
	"selectAProject": [
		"选择一个项目",
		"Select a project"
	],
	"selectAChangedFileOnTheLeftToView": [
		"从左侧点击变更文件，在这里查看 Diff 内容",
		"Select a changed file on the left to view its diff here"
	],
	"selectAFileOnTheLeftToViewIts": [
		"从左侧选择文件，在这里查看内容",
		"Select a file on the left to view its contents here"
	],
	"selectAProjectOnTheLeftToBrowseIts": [
		"从左侧选择项目，再浏览文件",
		"Select a project on the left to browse its files"
	],
	"resizeCommitMessageColumn": [
		"调整提交信息列宽",
		"Resize commit message column"
	],
	"resizeAuthorColumn": [
		"调整作者列宽",
		"Resize author column"
	],
	"searchHarnesses": [
		"搜索 Harness",
		"Search harnesses"
	],
	"searchHarnesses2": [
		"搜索 Harness…",
		"Search harnesses…"
	],
	"availableHarnesses": [
		"可用 Harness",
		"Available harnesses"
	],
	"noMatchingHarnesses": [
		"没有匹配的 Harness",
		"No matching harnesses"
	],
	"thisChatsHarnessIsFixedAfterTheFirstMessage": [
		"发送第一条消息后，此对话的 Harness 将固定。",
		"This chat's harness is fixed after the first message is sent."
	],
	"browseAllHarnesses": [
		"浏览全部 Harness",
		"Browse all harnesses"
	],
	"waitForTheCurrentOperationToFinishBeforeSwitching": [
		"暂时无法切换，请等待当前操作结束后重试。",
		"Wait for the current operation to finish before switching."
	],
	"chooseHarness": [
		"选择 Harness",
		"Choose harness"
	],
	"chooseThisChatsHarnessItIsFixedAfterThe": [
		"选择此对话的 Harness，发送第一条消息后固定",
		"Choose this chat's harness. It is fixed after the first message."
	],
	"codingAssistantWithAChoiceOfProvidersAndModels": [
		"灵活选择提供商与模型的编程助手",
		"Coding assistant with a choice of providers and models"
	],
	"runTasksWithCodexCliAndYourExistingConfiguration": [
		"使用 Codex CLI 与现有配置处理任务",
		"Run tasks with Codex CLI and your existing configuration"
	],
	"useClaudeCodeWithSupportForCcSwitchConfiguration": [
		"使用 Claude Code，兼容 CC Switch 配置",
		"Use Claude Code with support for CC Switch configuration"
	],
	"readonlyHistory": [
		"历史文本只读查看",
		"Read-only history"
	],
	"closeHistory": [
		"关闭历史文本",
		"Close history"
	],
	"readonlyHistoryViewingItDoesNotChangeTheCurrent": [
		"历史文本 · 只读。查看不会改变当前对话上下文。",
		"Read-only history. Viewing it does not change the current chat context."
	],
	"you": [
		"你",
		"You"
	],
	"image": [
		"图片",
		"Image"
	],
	"imagePreview": [
		"图片预览",
		"Image preview"
	],
	"closeImagePreview": [
		"关闭图片预览",
		"Close image preview"
	],
	"messageAttachment": [
		"消息附件",
		"Message attachment"
	],
	"messageQueue": [
		"待发送队列",
		"Message queue"
	],
	"editQueuedMessage": [
		"编辑排队消息",
		"Edit queued message"
	],
	"saveQueuedMessage": [
		"保存排队消息",
		"Save queued message"
	],
	"save": [
		"保存",
		"Save"
	],
	"cancelEditingQueuedMessage": [
		"取消编辑排队消息",
		"Cancel editing queued message"
	],
	"edit": [
		"编辑",
		"Edit"
	],
	"deleteQueuedMessage": [
		"删除排队消息",
		"Delete queued message"
	],
	"queuedMessageSentAsAnInterruption": [
		"排队消息已插话",
		"Queued message sent as an interruption"
	],
	"sendQueuedMessageAsAnInterruption": [
		"插话发送排队消息",
		"Send queued message as an interruption"
	],
	"interrupted": [
		"已插话",
		"Interrupted"
	],
	"interrupt": [
		"插话",
		"Interrupt"
	],
	"requestTimedOut": [
		"请求超时",
		"Request timed out"
	],
	"connectionInterrupted": [
		"连接中断",
		"Connection interrupted"
	],
	"rateLimitReached": [
		"请求频率受限",
		"Rate limit reached"
	],
	"authenticationFailed": [
		"身份验证失败",
		"Authentication failed"
	],
	"serverBusy": [
		"服务器繁忙",
		"Server busy"
	],
	"requestFailed": [
		"请求失败",
		"Request failed"
	],
	"reconnecting": [
		"正在重新连接",
		"Reconnecting"
	],
	"retried": [
		"已重试",
		"Retried"
	],
	"recovered": [
		"已恢复",
		"Recovered"
	],
	"retryUnsuccessful": [
		"重试未恢复",
		"Retry unsuccessful"
	],
	"retryStopped": [
		"已停止重试",
		"Retry stopped"
	],
	"httpStatus": [
		"HTTP 状态",
		"HTTP status"
	],
	"errorType": [
		"错误类型",
		"Error type"
	],
	"errorCode": [
		"错误码",
		"Error code"
	],
	"errorDetails": [
		"错误详情",
		"Error details"
	],
	"copyError": [
		"复制错误",
		"Copy error"
	],
	"expandAll": [
		"全部展开",
		"Expand all"
	],
	"collapseAll": [
		"全部折叠",
		"Collapse all"
	],
	"searchProjects": [
		"搜索项目",
		"Search projects"
	],
	"existingProjects": [
		"已有项目",
		"Existing projects"
	],
	"noMatchingProjects": [
		"没有匹配的项目",
		"No matching projects"
	],
	"addAProjectToStartBrowsing": [
		"暂无项目，添加一个项目开始浏览",
		"Add a project to start browsing"
	],
	"selectProject": [
		"选择项目",
		"Select project"
	],
	"chooseAProjectToBrowse": [
		"选择浏览项目",
		"Choose a project to browse"
	],
	"newProject": [
		"新建项目",
		"New project"
	],
	"returnToCurrentProject": [
		"回到当前项目",
		"Return to current project"
	],
	"reasoning": [
		"思考",
		"Reasoning"
	],
	"thinkingItThrough": [
		"正在整理思路…",
		"Thinking it through…"
	],
	"skiffsMessage": [
		"Skiff 的消息",
		"Skiff's message"
	],
	"result": [
		"执行结果",
		"Result"
	],
	"yourMessage": [
		"你的消息",
		"Your message"
	],
	"originalSearchMatch": [
		"搜索命中原文",
		"Original search match"
	],
	"stoppedManually": [
		"已手动停止",
		"Stopped manually"
	],
	"continue": [
		"继续",
		"Continue"
	],
	"interruptedResponseRegenerated": [
		"已中断的回复 · 已重新生成",
		"Interrupted response · Regenerated"
	],
	"thinking": [
		"正在思考…",
		"Thinking…"
	],
	"copyMessage": [
		"复制消息",
		"Copy message"
	],
	"editAndResend": [
		"编辑并重发",
		"Edit and resend"
	],
	"durationNotRecorded": [
		"用时未记录",
		"Duration not recorded"
	],
	"someCallsFailed": [
		"有调用失败",
		"Some calls failed"
	],
	"responseFailed": [
		"响应失败",
		"Response failed"
	],
	"waitingForResults": [
		"等待结果",
		"Waiting for results"
	],
	"noResultReceived": [
		"未收到结果",
		"No result received"
	],
	"stopped": [
		"已停止",
		"Stopped"
	],
	"outputLengthLimitReached": [
		"输出已达长度上限",
		"Output length limit reached"
	],
	"executionFailed": [
		"执行失败",
		"Execution failed"
	],
	"expand": [
		"展开",
		"Expand"
	],
	"noReasoningOrToolCallsRecordedForThisTurn": [
		"本轮没有记录思考或工具调用",
		"No reasoning or tool calls recorded for this turn"
	],
	"thisArchiveHasNoMessages": [
		"此归档没有消息",
		"This archive has no messages"
	],
	"startWithAnIdea": [
		"从一个想法开始",
		"Start with an idea"
	],
	"whatWouldYouLikeToDoToday": [
		"今天想做点什么？",
		"What would you like to do today?"
	],
	"writeCodeExploreIdeasAndBringThemToLife": [
		"一起写代码、理清思路，把想法变成现实。",
		"Write code, explore ideas and bring them to life."
	],
	"helpMeUnderstandThisProjectsStructureAndCoreModules": [
		"帮我了解这个项目的结构和核心模块。",
		"Help me understand this project's structure and core modules."
	],
	"exploreTheProject": [
		"了解项目",
		"Explore the project"
	],
	"understandItsStructureAndCoreModules": [
		"梳理结构与核心模块",
		"Understand its structure and core modules"
	],
	"checkThisProjectForPotentialProblemsAndSuggestImprovements": [
		"帮我检查项目中的潜在问题，并给出改进建议。",
		"Check this project for potential problems and suggest improvements."
	],
	"reviewCode": [
		"检查代码",
		"Review code"
	],
	"findProblemsAndImproveTheImplementation": [
		"发现问题，改进实现",
		"Find problems and improve the implementation"
	],
	"helpMeImplementANewFeature": [
		"帮我实现一个新功能：",
		"Help me implement a new feature:"
	],
	"buildAFeature": [
		"实现功能",
		"Build a feature"
	],
	"turnAnIdeaIntoWorkingCode": [
		"从想法到可运行的代码",
		"Turn an idea into working code"
	],
	"chooseASuggestionAddDetailsThenPressEnterTo": [
		"点击建议填入草稿，补充后按 Enter 发送",
		"Choose a suggestion, add details, then press Enter to send"
	],
	"unknownError": [
		"未知错误",
		"Unknown error"
	],
	"scrollToBottom": [
		"回到底部",
		"Scroll to bottom"
	],
	"newContentScrollToBottom": [
		"有新内容 · 回到底部",
		"New content · Scroll to bottom"
	],
	"skiffIsGeneratingAResponse": [
		"Skiff 正在生成回复",
		"Skiff is generating a response"
	],
	"responseReady": [
		"回复已就绪",
		"Response ready"
	]
} as const;
export const shellContentZh = translationColumn(entries, 0);
export const shellContentEn = translationColumn(entries, 1);
