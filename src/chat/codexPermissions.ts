import { message as productMessage, renderMessage } from "../i18n/message";
import { i18n as uiI18n } from "../i18n/core";
import { CodexRpcError, type CodexRpc } from "../rpc/CodexRpc";

export type CodexPermissionMode = "ask" | "full";
export interface EffectiveCodexPermissions {
	approval: string;
	reviewer: string;
	sandbox: string;
	network: boolean | undefined;
	writableRoots: string[];
}
export interface CodexPermissionSupport {
	disallowed: Partial<Record<CodexPermissionMode, string>>;
	windowsSandbox?: "ready" | "notConfigured" | "updateRequired" | "unknown";
	warning?: string;
}
export interface CodexPermissionsState {
	/** Missing means an older conversation still inherits Codex configuration. */
	mode?: CodexPermissionMode;
	fullAccessConfirmed?: boolean;
	effective?: EffectiveCodexPermissions;
	support?: CodexPermissionSupport;
	changing?: boolean;
	uncertain?: boolean;
	error?: string;
}
const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
export const normalizePermissionMode = (value: unknown): CodexPermissionMode | undefined => value === "ask" || value === "full" ? value : undefined;
export const permissionProfile = (mode: CodexPermissionMode) => mode === "ask" ? ":workspace" : ":danger-full-access";
export function codexPermissionParams(mode?: CodexPermissionMode): Record<string, unknown> {
	return mode ? { permissions: permissionProfile(mode), approvalPolicy: mode === "ask" ? "on-request" : "never", approvalsReviewer: "user" } : {};
}
export function readEffectivePermissions(value: unknown): EffectiveCodexPermissions | undefined {
	const input = object(value), sandbox = object(input.sandboxPolicy ?? input.sandbox);
	if (typeof sandbox.type !== "string" || input.approvalPolicy === undefined) return undefined;
	return { approval: typeof input.approvalPolicy === "string" ? input.approvalPolicy : "custom", reviewer: typeof input.approvalsReviewer === "string" ? input.approvalsReviewer : "unknown", sandbox: sandbox.type, network: typeof sandbox.networkAccess === "boolean" ? sandbox.networkAccess : undefined, writableRoots: Array.isArray(sandbox.writableRoots) ? sandbox.writableRoots.filter((root): root is string => typeof root === "string") : [] };
}
const pathKey = (path: string) => /^[a-z]:[\\/]|^\\\\/i.test(path) ? path.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase() : path.replace(/\/+$/, "");
export function permissionMatches(effective: EffectiveCodexPermissions | undefined, mode: CodexPermissionMode, cwd: string): boolean {
	if (!effective) return false;
	if (mode === "full") return effective.sandbox === "dangerFullAccess" && effective.approval === "never";
	return effective.sandbox === "workspaceWrite" && effective.network === false && effective.approval === "on-request" && effective.reviewer === "user" && effective.writableRoots.every(root => pathKey(root) === pathKey(cwd));
}
export function effectivePermissionLabel(effective?: EffectiveCodexPermissions, cwd = ""): string {
	if (!effective) return uiI18n.t("permissionsContent:notYetConfirmed");
	if (effective.sandbox === "dangerFullAccess" && effective.approval === "never") return uiI18n.t("permissionsContent:fullAccess");
	if (effective.reviewer === "auto_review" || effective.reviewer === "guardian_subagent") return uiI18n.t("permissionsContent:automaticReview");
	if (effective.sandbox === "readOnly") return uiI18n.t("permissionsContent:readonly");
	if (permissionMatches(effective, "ask", cwd)) return uiI18n.t("permissionsContent:askForApproval");
	return uiI18n.t("permissionsContent:customPermissions");
}
export function permissionBlockReason(state: CodexPermissionsState | undefined, cwd: string): string | undefined {
	if (!state || state.changing) return uiI18n.t("permissionsContent:confirmingCodexPermissionsPleaseWait");
	if (state.uncertain || !state.effective) return renderMessage(state.error) || uiI18n.t("permissionsContent:couldNotConfirmEffectiveCodexPermissionsReconnectBeforeSending");
	if (state.mode && !permissionMatches(state.effective, state.mode, cwd)) return uiI18n.t("permissionsContent:effectiveCodexPermissionsDoNotMatchTheSelectedMode");
	if (state.mode && state.support?.disallowed[state.mode]) return renderMessage(state.support.disallowed[state.mode]);
	if (state.mode === "ask" && state.support?.windowsSandbox && state.support.windowsSandbox !== "ready") return uiI18n.t("permissionsContent:theWindowsSandboxIsNotReadySetItUp2");
}
type PermissionRpc = Pick<CodexRpc, "request" | "onEvent">;
export async function readPermissionSupport(rpc: Pick<CodexRpc, "request">, windows: boolean): Promise<CodexPermissionSupport> {
	const [requirements, profiles, sandbox] = await Promise.allSettled([
		rpc.request("configRequirements/read"), rpc.request("permissionProfile/list"), windows ? rpc.request("windowsSandbox/readiness") : Promise.resolve(undefined),
	]);
	const support: CodexPermissionSupport = { disallowed: {} };
	if (requirements.status === "rejected" || profiles.status === "rejected") {
		support.warning = productMessage("permissionsContent:couldNotReadAvailablePermissionModesCheckTheCodex");
		support.disallowed = { ask: support.warning, full: support.warning };
	} else {
		const constraints = object(object(requirements.value).requirements), data = object(profiles.value).data;
		for (const mode of ["ask", "full"] as const) {
			const profile = Array.isArray(data) ? data.map(object).find(item => item.id === permissionProfile(mode)) : undefined;
			const approvals = constraints.allowedApprovalPolicies, sandboxes = constraints.allowedSandboxModes;
			if (!profile || profile.allowed !== true || (Array.isArray(approvals) && !approvals.includes(mode === "ask" ? "on-request" : "never")) || (Array.isArray(sandboxes) && !sandboxes.includes(mode === "ask" ? "workspace-write" : "danger-full-access"))) support.disallowed[mode] = productMessage("permissionsContent:theCurrentCodexConfigurationOrManagedPolicyDoesNot");
		}
	}
	if (windows) {
		const status = sandbox.status === "fulfilled" ? object(sandbox.value).status : undefined;
		support.windowsSandbox = status === "ready" || status === "notConfigured" || status === "updateRequired" ? status : "unknown";
	}
	return support;
}

/** An ACK alone is insufficient: wait for Codex's effective settings notification. */
export async function applyCodexPermissionMode(rpc: PermissionRpc, threadId: string, mode: CodexPermissionMode, timeout = 5000): Promise<EffectiveCodexPermissions> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let off: (() => void) | undefined;
	const changed = new Promise<EffectiveCodexPermissions>((resolve, reject) => {
		timer = setTimeout(() => reject(new Error(productMessage("permissionsContent:codexDidNotConfirmEffectivePermissionsTheOutcomeIs"))), timeout);
		off = rpc.onEvent(event => {
			if (event.method !== "thread/settings/updated" || event.params.threadId !== threadId) return;
			const effective = readEffectivePermissions(event.params.threadSettings);
			if (effective) resolve(effective);
		});
	});
	try {
		const [, effective] = await Promise.all([rpc.request("thread/settings/update", { threadId, ...codexPermissionParams(mode) }), changed]);
		return effective;
	} finally { clearTimeout(timer); off?.(); }
}
export function permissionError(error: unknown): string {
	return error instanceof CodexRpcError && error.code === -32601 ? productMessage("permissionsContent:thisCodexVersionDoesNotSupportSwitchingPermissionsUpgrade") : error instanceof Error ? error.message : String(error);
}
