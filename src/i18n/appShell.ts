import { translationColumn } from "./pairs.ts";
const entries = {
	loadingChat: ["正在加载对话，请稍后再试", "Chat is loading. Try again shortly."], loadingConfig: ["正在加载对话或更新配置，请稍后再试", "Loading a chat or updating configuration. Try again shortly."],
	loadingWorkspace: ["正在加载对话或切换工作区，请稍后再试", "Loading a chat or switching workspaces. Try again shortly."], nextSession: ["当前对话运行中，修改将在下次会话生效", "This chat is running. Changes apply to the next session."],
	browserCleanup: ["浏览器资源处理未完成，已保留对话记录：{{detail}}", "Browser cleanup did not finish. Chat records were retained: {{detail}}"], deleteFailed: ["永久删除失败：{{detail}}", "Permanent deletion failed: {{detail}}"],
	deleteProjectFailed: ["永久删除项目未完成，已保留项目与对话索引。{{detail}}", "Project deletion did not finish. Project and chat indexes were retained. {{detail}}"],
	chooseModel: ["请先选择已启用的供应商和模型", "Choose an enabled provider and model first"], viewChanges: ["查看变更", "View changes"], viewFile: ["查看文件", "View file"],
	connecting: ["连接中", "Connecting"], disconnected: ["未连接", "Disconnected"], awaitingConfirmation: ["等待确认", "Awaiting confirmation"], running: ["运行中", "Running"], connected: ["已连接", "Connected"],
	project: ["所属项目：{{name}}", "Project: {{name}}"], newChat: ["新对话", "New chat"], waiting: ["等待响应", "Waiting for response"],
	browser: ["浏览器", "Browser"], voyage: ["航行台", "Voyage dashboard"], close: ["关闭", "Close"], retry: ["重试", "Retry"],
	codeWorkspace: ["Code 工作区", "Code workspace"], settingsNavigation: ["设置分类导航", "Settings navigation"], resizeNavigation: ["调整左侧导航宽度", "Resize left navigation"], resizeDesign: ["调整设计导航宽度", "Resize design navigation"],
	unlockedHarness: ["{{name}} · 未锁定，发送前可切换", "{{name}} · Unlocked; switch before sending"],
} as const;
export const appShellZh = translationColumn(entries, 0);
export const appShellEn = translationColumn(entries, 1);
