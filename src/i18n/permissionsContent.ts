import { translationColumn } from "./pairs.ts";

const entries = {
	"askForApproval": [
		"请求批准",
		"Ask for approval"
	],
	"workInsideThisProjectAskBeforeAccessingTheNetwork": [
		"在当前项目内工作；访问网络或修改项目外文件时询问。",
		"Work inside this project; ask before accessing the network or modifying files outside it."
	],
	"fullAccess": [
		"完全访问",
		"Full access"
	],
	"allowNetworkAccessAndChangesOutsideTheProjectWithout": [
		"允许访问网络和修改项目外文件，无需通常的逐项批准。",
		"Allow network access and changes outside the project without routine per-action approval."
	],
	"confirmingPermissions": [
		"确认权限…",
		"Confirming permissions…"
	],
	"useConfiguration": [
		"沿用配置",
		"Use configuration"
	],
	"permissionsUnconfirmed": [
		"权限待确认",
		"Permissions unconfirmed"
	],
	"permissionsWereNotChangedReviewTheNoticeOrRetry": [
		"权限未切换，请查看提示或等待当前操作结束后重试。",
		"Permissions were not changed. Review the notice or retry after the current operation finishes."
	],
	"codexPermissions": [
		"Codex 权限",
		"Codex permissions"
	],
	"selectedPermissions": [
		"所选权限",
		"Selected permissions"
	],
	"usingCodexConfiguration": [
		"沿用 Codex 配置",
		"Using Codex configuration"
	],
	"codexPermissionSettings": [
		"Codex 权限设置",
		"Codex permission settings"
	],
	"howShouldCodexRunActions": [
		"Codex 如何执行操作？",
		"How should Codex run actions?"
	],
	"permissionMode": [
		"权限模式",
		"Permission mode"
	],
	"recommended": [
		"推荐",
		"Recommended"
	],
	"effectivePermissions": [
		"实际生效",
		"Effective permissions"
	],
	"approval": [
		"审批：",
		"Approval: "
	],
	"noRoutinePeractionApproval": [
		"无需通常的逐项批准",
		"No routine per-action approval"
	],
	"userApproval": [
		"由用户决定",
		"User approval"
	],
	"unconfirmed": [
		"未确认",
		"Unconfirmed"
	],
	"automaticReview": [
		"自动审查",
		"Automatic review"
	],
	"changesApplyToTheNextOperation": [
		"调整应用于下一轮操作。",
		"Changes apply to the next operation."
	],
	"selectingAModeOverridesThisChatOnly": [
		"选择模式后仅覆盖此对话。",
		"Selecting a mode overrides this chat only."
	],
	"permissionsCanBeChangedAfterTheCurrentTaskOr": [
		"当前任务或操作结束后可调整权限。",
		"Permissions can be changed after the current task or operation finishes."
	],
	"theWindowsSandboxIsNotReadySetItUp": [
		"Windows 沙箱未就绪；请求批准模式需在 Codex CLI 完成沙箱配置后使用。",
		"The Windows sandbox is not ready. Set it up in Codex CLI before using approval mode."
	],
	"checking": [
		"检测中…",
		"Checking…"
	],
	"checkAgain": [
		"重新检测",
		"Check again"
	],
	"reconnect": [
		"重新连接",
		"Reconnect"
	],
	"enableFullAccess": [
		"启用完全访问？",
		"Enable full access?"
	],
	"codexWillBeAbleToAccessTheNetworkAnd": [
		"Codex 将能够访问网络并修改项目外文件，无需通常的逐项批准。此选择仅用于当前对话，仍受系统权限和组织策略限制。",
		"Codex will be able to access the network and modify files outside this project without routine per-action approval. This choice applies only to this chat and remains subject to system permissions and organization policies."
	],
	"enableFullAccess2": [
		"启用完全访问",
		"Enable full access"
	],
	"notYetConfirmed": [
		"尚未确认",
		"Not yet confirmed"
	],
	"readonly": [
		"只读",
		"Read-only"
	],
	"customPermissions": [
		"自定义权限",
		"Custom permissions"
	],
	"confirmingCodexPermissionsPleaseWait": [
		"正在确认 Codex 权限，请稍候。",
		"Confirming Codex permissions. Please wait."
	],
	"couldNotConfirmEffectiveCodexPermissionsReconnectBeforeSending": [
		"无法确认 Codex 实际权限，请重新连接后再发送。",
		"Could not confirm effective Codex permissions. Reconnect before sending."
	],
	"effectiveCodexPermissionsDoNotMatchTheSelectedMode": [
		"Codex 实际权限与所选模式不一致，请重新选择权限或重新连接。",
		"Effective Codex permissions do not match the selected mode. Select permissions again or reconnect."
	],
	"theWindowsSandboxIsNotReadySetItUp2": [
		"Windows 沙箱尚未就绪，请在 Codex CLI 完成沙箱配置后重新检测。",
		"The Windows sandbox is not ready. Set it up in Codex CLI, then check again."
	],
	"couldNotReadAvailablePermissionModesCheckTheCodex": [
		"无法读取可用权限模式，请检查 Codex 版本或重新检测。",
		"Could not read available permission modes. Check the Codex version or try again."
	],
	"theCurrentCodexConfigurationOrManagedPolicyDoesNot": [
		"当前 Codex 配置或管理策略不允许此模式。",
		"The current Codex configuration or managed policy does not allow this mode."
	],
	"codexDidNotConfirmEffectivePermissionsTheOutcomeIs": [
		"Codex 未确认实际权限，结果不明，请重新连接。",
		"Codex did not confirm effective permissions. The outcome is unknown; reconnect."
	],
	"thisCodexVersionDoesNotSupportSwitchingPermissionsUpgrade": [
		"当前 Codex 版本不支持权限切换，请升级 Codex CLI 后重新连接。",
		"This Codex version does not support switching permissions. Upgrade Codex CLI and reconnect."
	]
} as const;
export const permissionsContentZh = translationColumn(entries, 0);
export const permissionsContentEn = translationColumn(entries, 1);
