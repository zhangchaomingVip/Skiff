import { translationColumn } from "./pairs.ts";

const entries = {
	changes: ["更改", "Changes"], unversioned: ["未跟踪文件", "Unversioned Files"],
	fileCount_one: ["{{count}} 个文件", "{{count}} file"], fileCount_other: ["{{count}} 个文件", "{{count}} files"],
	localProject: ["本地项目","Local project"],
	commitPlaceholder: ["提交说明（Ctrl+Enter）","Commit message (Ctrl+Enter)"],
	commit: ["提交","Commit"],
	commitAndPush: ["提交并推送","Commit and Push"],
	pushCommit: ["推送提交","Push Commit"],
	push: ["推送","Push"],
	gitTree: ["提交历史","Git Tree"],
	updateProject: ["更新项目","Update Project"],
	prompt: ["提示词","Prompt"],
	studio: ["创作台","Studio"],
	errorLabel: ["错误","error"],
	"addressBar": [
		"地址栏",
		"Address bar"
	],
	"searchOrEnterAUrl": [
		"搜索或输入网址",
		"Search or enter a URL"
	],
	"historySuggestions": [
		"浏览历史建议",
		"History suggestions"
	],
	"clickTheViewToTakeControl": [
		"点击画面即接管浏览器",
		"Click the view to take control"
	],
	"browserViewForThisChat": [
		"当前对话的浏览器画面",
		"Browser view for this chat"
	],
	"browserKeyboardInput": [
		"浏览器键盘输入",
		"Browser keyboard input"
	],
	"viewDisconnected": [
		"画面连接已断开",
		"View disconnected"
	],
	"waitingForTheBrowserView": [
		"等待浏览器画面…",
		"Waiting for the browser view…"
	],
	"connectingToTheView": [
		"正在连接画面…",
		"Connecting to the view…"
	],
	"thisViewHasExpiredReconnectToLoadTheLatest": [
		"当前画面已失效。重新连接会读取最新页面，不会重复执行操作。",
		"This view has expired. Reconnect to load the latest page without repeating actions."
	],
	"connectToThisChatsBrowser": [
		"连接到当前对话的浏览器。",
		"Connect to this chat's browser."
	],
	"reconnectView": [
		"重新连接画面",
		"Reconnect view"
	],
	"connectTheViewToBrowseHistory": [
		"画面尚未连接，暂时无法浏览历史",
		"Connect the view to browse history"
	],
	"connectTheViewToRefreshThePage": [
		"画面尚未连接，暂时无法刷新网页",
		"Connect the view to refresh the page"
	],
	"couldNotRefreshThePageReconnectTheView": [
		"刷新网页失败，请重新连接画面",
		"Could not refresh the page. Reconnect the view."
	],
	"navigation": [
		"网页跳转",
		"Navigation"
	],
	"history": [
		"浏览历史",
		"History"
	],
	"browser": [
		"浏览器",
		"Browser"
	],
	"browserView": [
		"浏览器画面",
		"Browser view"
	],
	"processingControlRequest": [
		"正在处理控制请求",
		"Processing control request"
	],
	"browserTabs": [
		"浏览器标签页",
		"Browser tabs"
	],
	"closeTab": [
		"关闭标签页",
		"Close tab"
	],
	"newTab": [
		"新建标签页",
		"New tab"
	],
	"restoreBrowserWidth": [
		"还原浏览器宽度",
		"Restore browser width"
	],
	"maximizeBrowser": [
		"最大化浏览器",
		"Maximize browser"
	],
	"backToChat": [
		"返回对话",
		"Back to chat"
	],
	"collapseBrowser": [
		"收起浏览器",
		"Collapse browser"
	],
	"pageNavigation": [
		"网页导航",
		"Page navigation"
	],
	"back": [
		"后退",
		"Back"
	],
	"noPreviousPage": [
		"没有可后退的页面",
		"No previous page"
	],
	"forward": [
		"前进",
		"Forward"
	],
	"noNextPage": [
		"没有可前进的页面",
		"No next page"
	],
	"refreshPage": [
		"刷新网页",
		"Refresh page"
	],
	"reloadCurrentPage": [
		"重新加载当前网页",
		"Reload current page"
	],
	"noPageOpen": [
		"尚未打开网页",
		"No page open"
	],
	"newTab2": [
		"新标签页",
		"New tab"
	],
	"moreBrowserActions": [
		"更多浏览器操作",
		"More browser actions"
	],
	"browserMenu": [
		"浏览器菜单",
		"Browser menu"
	],
	"pageZoom": [
		"网页缩放",
		"Page zoom"
	],
	"zoomOut": [
		"缩小网页",
		"Zoom out"
	],
	"zoomIsAvailableWhenTheViewIsReady": [
		"浏览器画面就绪后可缩放",
		"Zoom is available when the view is ready"
	],
	"clickToResetTo100": [
		"点击恢复 100%",
		"Click to reset to 100%"
	],
	"zoomIn": [
		"放大网页",
		"Zoom in"
	],
	"askAiToReadThisPage": [
		"让 AI 读取当前页",
		"Ask AI to read this page"
	],
	"handBackToAi": [
		"交还 AI 继续任务",
		"Hand back to AI"
	],
	"continueBrowsingTask": [
		"继续浏览任务",
		"Continue browsing task"
	],
	"closeBrowser": [
		"关闭浏览器",
		"Close browser"
	],
	"viewPaused": [
		"画面已暂停",
		"View paused"
	],
	"returnToThisChatToSeeTheLatestView": [
		"返回此对话后显示最新画面，浏览器任务继续运行。",
		"Return to this chat to see the latest view. The browser task is still running."
	],
	"browserServiceUnavailable": [
		"浏览器服务暂不可用",
		"Browser service unavailable"
	],
	"startingBrowser": [
		"正在启动浏览器…",
		"Starting browser…"
	],
	"closingBrowser": [
		"正在关闭浏览器…",
		"Closing browser…"
	],
	"browserClosed": [
		"浏览器已关闭",
		"Browser closed"
	],
	"checkingBrowser": [
		"正在检查浏览器…",
		"Checking browser…"
	],
	"browserNotReady": [
		"浏览器尚未就绪",
		"Browser not ready"
	],
	"aiBrowserDisabled": [
		"AI 浏览器尚未启用",
		"AI browser disabled"
	],
	"openTheBrowserToGetStarted": [
		"打开浏览器开始浏览",
		"Open the browser to get started"
	],
	"reopeningClosesCurrentPagesAndKeepsThisChatsSignin": [
		"重新打开会关闭当前页面，保留此对话的登录状态。",
		"Reopening closes current pages and keeps this chat's sign-in state."
	],
	"theFirstLaunchMayTakeAFewSecondsThe": [
		"首次启动可能需要几秒，画面就绪后会自动显示。",
		"The first launch may take a few seconds. The view appears when ready."
	],
	"currentPagesAreClosedOpenTheBrowserYourselfOr": [
		"当前页面已关闭。可以自己打开浏览器继续浏览，也可以让 AI 打开网页。",
		"Current pages are closed. Open the browser yourself or ask AI to open a page."
	],
	"enableItInSettingsToBrowseYourselfOrLet": [
		"在设置中开启后，可以自己浏览或交给 AI。",
		"Enable it in settings to browse yourself or let AI help."
	],
	"enterAUrlOrOpenATabHandThe": [
		"先自己输入网址、开标签；需要 AI 时，把当前页面交给它。",
		"Enter a URL or open a tab. Hand the page to AI when you need help."
	],
	"preparingAgainClosesCurrentPagesAndKeepsThisChats": [
		"重新准备会关闭当前页面，保留此对话的登录状态。",
		"Preparing again closes current pages and keeps this chat's sign-in state."
	],
	"reopenBrowser": [
		"重新打开浏览器",
		"Reopen browser"
	],
	"waitForTheCurrentTurnToFinishBeforePreparing": [
		"请等待当前轮次结束后再重新准备",
		"Wait for the current turn to finish before preparing again"
	],
	"closeAndPrepareAgain": [
		"关闭并重新准备",
		"Close and prepare again"
	],
	"checkAgain": [
		"重新检测",
		"Check again"
	],
	"openBrowser": [
		"打开浏览器",
		"Open browser"
	],
	"checking": [
		"正在检测…",
		"Checking…"
	],
	"browserSettings": [
		"浏览器设置",
		"Browser settings"
	],
	"resizeBrowserPanel": [
		"调整浏览器面板宽度",
		"Resize browser panel"
	],
	"today": [
		"今日",
		"Today"
	],
	"yesterday": [
		"昨日",
		"Yesterday"
	],
	"assetPreview": [
		"作品预览",
		"Asset preview"
	],
	"closeAssetPreview": [
		"关闭作品预览",
		"Close asset preview"
	],
	"restoreToTimeline": [
		"恢复到作品流",
		"Restore to timeline"
	],
	"useAsReference": [
		"用作参考图",
		"Use as reference"
	],
	"useAsFirstFrame": [
		"用作首帧",
		"Use as first frame"
	],
	"moveToChat": [
		"移到对话…",
		"Move to chat…"
	],
	"filterAssets": [
		"作品筛选",
		"Filter assets"
	],
	"removed": [
		"已移除",
		"Removed"
	],
	"noRemovedAssets": [
		"没有已移除的作品",
		"No removed assets"
	],
	"noVideosYet": [
		"还没有视频",
		"No videos yet"
	],
	"noImagesYet": [
		"还没有图片",
		"No images yet"
	],
	"imagesRemovedFromTheTimelineAppearHereAndCan": [
		"从作品流移除的图片会收在这里，可随时恢复。",
		"Images removed from the timeline appear here and can be restored anytime."
	],
	"assetLibrary": [
		"资产库",
		"Asset library"
	],
	"noAssetsYet": [
		"还没有素材",
		"No assets yet"
	],
	"generatedAndImportedAssetsAppearHereGroupedByDate": [
		"生成或导入作品后，会在这里按日期集中展示。",
		"Generated and imported assets appear here, grouped by date."
	],
	"imageHistory": [
		"历史垫图",
		"Image history"
	],
	"firstFrame": [
		"首帧",
		"First frame"
	],
	"referenceImage": [
		"参考图",
		"Reference image"
	],
	"closeImageHistory": [
		"关闭历史垫图",
		"Close image history"
	],
	"noPreviousImagesAvailable": [
		"还没有可垫图的历史图片",
		"No previous images available"
	],
	"generatedImagesAppearHereByDateReadyToUse": [
		"生成图片后，会按日期出现在这里，可随时垫入输入框。",
		"Generated images appear here by date, ready to use as references."
	],
	"showInFileExplorer": [
		"在资源管理器中显示",
		"Show in File Explorer"
	],
	"noWorkspaceChanges": [
		"工作区没有变更",
		"No workspace changes"
	],
	"current": [
		"当前",
		"Current"
	],
	"branchTree": [
		"分支树",
		"Branch tree"
	],
	"searchBranchesOrTags": [
		"搜索分支或标签",
		"Search branches or tags"
	],
	"branchOrTag": [
		"分支或标签",
		"Branch or tag"
	],
	"allBranches": [
		"所有分支",
		"All branches"
	],
	"headCurrentCommit": [
		"HEAD · 当前提交",
		"HEAD · Current commit"
	],
	"localBranches": [
		"本地分支",
		"Local branches"
	],
	"remoteBranches": [
		"远程分支",
		"Remote branches"
	],
	"tags": [
		"标签",
		"Tags"
	],
	"noMatchingBranchesOrTags": [
		"没有匹配的分支或标签",
		"No matching branches or tags"
	],
	"entireRepository": [
		"整个仓库",
		"Entire repository"
	],
	"historicalFileDiff": [
		"历史文件 Diff",
		"Historical file diff"
	],
	"closeHistoricalDiff": [
		"关闭历史 Diff",
		"Close historical diff"
	],
	"loadingHistoricalDiff": [
		"正在读取历史 Diff…",
		"Loading historical diff…"
	],
	"retryDiff": [
		"重试 Diff",
		"Retry diff"
	],
	"binaryFileTextDiffUnavailable": [
		"二进制文件，无法显示文本差异",
		"Binary file; text diff unavailable"
	],
	"noTextChangesInThisFileItsPathOr": [
		"此文件没有文本差异（可能仅更改了路径或权限）。",
		"No text changes in this file. Its path or permissions may have changed."
	],
	"diffExceeds2MbShowingTheBeginningOnly": [
		"Diff 超过 2 MB，仅显示前段内容",
		"Diff exceeds 2 MB; showing the beginning only"
	],
	"filesChangedInCommit": [
		"提交变更文件",
		"Files changed in commit"
	],
	"resizeCommitFilesPane": [
		"调整提交文件区高度",
		"Resize commit files pane"
	],
	"commitDetails": [
		"提交详情",
		"Commit details"
	],
	"copyCommitHash": [
		"复制提交 hash",
		"Copy commit hash"
	],
	"loadingCommit": [
		"正在读取提交…",
		"Loading commit…"
	],
	"retryCommitDetails": [
		"重试提交详情",
		"Retry commit details"
	],
	"changedFiles": [
		"变更文件",
		"Changed files"
	],
	"thisCommitHasNoChangesWithinTheProject": [
		"此提交在项目范围内没有文件变更",
		"This commit has no changes within the project"
	],
	"initialCommitComparedWithAnEmptyDirectory": [
		"初始提交 · 与空目录比较",
		"Initial commit · Compared with an empty directory"
	],
	"gitHistoryTree": [
		"Git Tree 历史",
		"Git history tree"
	],
	"commitHistory": [
		"提交历史",
		"Commit history"
	],
	"branches": [
		"分支",
		"Branches"
	],
	"selectAProjectToBrowseCommitHistory": [
		"选择一个项目以浏览提交历史",
		"Select a project to browse commit history"
	],
	"localProjectWithoutAGitRepository": [
		"本地项目，尚未创建 Git 仓库",
		"Local project without a Git repository"
	],
	"commits": [
		"提交记录",
		"Commits"
	],
	"searchLoadedCommits": [
		"搜索已加载提交",
		"Search loaded commits"
	],
	"searchLoadedCommitsAuthorsOrHashes": [
		"搜索已加载提交、作者或 hash",
		"Search loaded commits, authors, or hashes"
	],
	"retryHistory": [
		"重试历史",
		"Retry history"
	],
	"viewAllBranches": [
		"查看所有分支",
		"View all branches"
	],
	"loadingCommitHistory": [
		"正在读取提交历史…",
		"Loading commit history…"
	],
	"commitList": [
		"提交列表",
		"Commit list"
	],
	"noMatchingCommitsInLoadedHistory": [
		"已加载记录中没有匹配的提交",
		"No matching commits in loaded history"
	],
	"noCommitsInThisScope": [
		"此范围暂无提交",
		"No commits in this scope"
	],
	"loadMoreCommits": [
		"加载更多提交",
		"Load more commits"
	],
	"showingTheLatest1000CommitsSelectABranchTo": [
		"已显示最近 1000 条，请选择分支缩小范围",
		"Showing the latest 1,000 commits. Select a branch to narrow the scope."
	],
	"selectACommitToSeeDetails": [
		"选择提交查看详情",
		"Select a commit to see details"
	],
	"collapse": [
		"收起",
		"Collapse"
	],
	"view": [
		"查看",
		"View"
	],
	"openInBrowser": [
		"在浏览器打开",
		"Open in browser"
	],
	"imageInReply": [
		"回复中的图片",
		"Image in reply"
	],
	"modified": [
		"已修改",
		"Modified"
	],
	"added": [
		"已新增",
		"Added"
	],
	"untracked": [
		"未跟踪",
		"Untracked"
	],
	"deleted": [
		"已删除",
		"Deleted"
	],
	"renamed": [
		"已重命名",
		"Renamed"
	],
	"conflicted": [
		"存在冲突",
		"Conflicted"
	],
	"loading": [
		"加载中…",
		"Loading…"
	],
	"couldNotLoadRetry": [
		"读取失败，重试",
		"Could not load. Retry"
	],
	"emptyFolder": [
		"空文件夹",
		"Empty folder"
	],
	"showingTheFirst500Entries": [
		"仅显示前 500 项",
		"Showing the first 500 entries"
	],
	"projectFiles": [
		"项目文件",
		"Project files"
	],
	"refreshFileTree": [
		"刷新文件树",
		"Refresh file tree"
	],
	"selectAProjectToBrowseFiles": [
		"选择一个项目以浏览文件",
		"Select a project to browse files"
	],
	"loadingFiles": [
		"正在读取文件…",
		"Loading files…"
	],
	"retry": [
		"重试",
		"Retry"
	],
	"projectDirectoryIsEmpty": [
		"项目目录为空",
		"Project directory is empty"
	],
	"tooManyEntriesShowingTheFirst500": [
		"目录内容过多，仅显示前 500 项",
		"Too many entries; showing the first 500"
	],
	"validating": [
		"正在校验…",
		"Validating…"
	],
	"restoringSelectedFiles": [
		"正在恢复所选文件…",
		"Restoring selected files…"
	],
	"gitChanges": [
		"Git 变更",
		"Git changes"
	],
	"refreshGitStatus": [
		"刷新 Git 状态",
		"Refresh Git status"
	],
	"selectAProjectToSeeGitChanges": [
		"选择一个项目以查看 Git 变更",
		"Select a project to see Git changes"
	],
	"local": [
		"本地",
		"Local"
	],
	"loadingGitStatus": [
		"正在读取 Git 状态…",
		"Loading Git status…"
	],
	"restoreSelected": [
		"恢复所选",
		"Restore selected"
	],
	"selectedFileCountsByType": [
		"所选文件分类统计",
		"Selected file counts by type"
	],
	"commitMessage": [
		"提交信息",
		"Commit message"
	],
	"commitSelectedFilesAndPushTheCurrentBranchTo": [
		"提交所选文件，并推送当前分支到已配置的上游",
		"Commit selected files and push the current branch to its configured upstream"
	],
	"restoreSelectedFiles": [
		"恢复所选文件",
		"Restore selected files"
	],
	"restoreToCurrentHead": [
		"恢复到当前 HEAD？",
		"Restore to current HEAD?"
	],
	"close": [
		"关闭",
		"Close"
	],
	"cancel": [
		"取消",
		"Cancel"
	],
	"confirmRestore": [
		"确认恢复",
		"Confirm restore"
	],
	"pushDestination": [
		"推送路径",
		"Push destination"
	],
	"noRemoteUpstreamConfigured": [
		"未配置远程上游",
		"No remote upstream configured"
	],
	"files": [
		"文件",
		"Files"
	],
	"projectFilesAndCommits": [
		"项目文件与提交",
		"Project files and commits"
	],
	"created": [
		"已创建",
		"Created"
	],
	"edited": [
		"已编辑",
		"Edited"
	],
	"noRelevantResultsFound": [
		"没有找到相关结果。",
		"No relevant results found."
	]
} as const;
export const workspaceContentZh = translationColumn(entries, 0);
export const workspaceContentEn = translationColumn(entries, 1);
