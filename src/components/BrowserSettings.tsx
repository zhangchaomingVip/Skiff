import { renderMessage } from "../i18n/message";
import { useTranslation } from "../i18n/react";
import { useEffect, useState, type FormEvent } from "react";
import { browserNative, type BrowserDependencies } from "../browser/native";
import { displayPath, pathProblem, splitPath } from "../browser/paths";
import { CopyButton } from "./CopyButton";
import { Icon } from "./Icon";
import { Button, Input } from "./ui";
import { DisclosureLabel } from "./Disclosure";

type StatusTone = "ready" | "pending" | "error" | "missing" | "checking" | "idle";

/** Result of the last action on this panel, shown under the status chips. */
type NoticeAction = "rechecked" | "customSaved" | "autoRestored";
type Notice = { tone: StatusTone; action: NoticeAction; detail?: string };
const describe = (action: NoticeAction, value: BrowserDependencies): Notice => ({ tone: value.ready ? "ready" : "missing", action, detail: value.message });

export function BrowserSettings({ onSaved }: { onSaved: () => void }) {
	const { t } = useTranslation("preferences");
	const [status, setStatus] = useState<BrowserDependencies>();
	const [checking, setChecking] = useState(true);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string>();
	// A rejected path has to stay next to the input that caused it, so it never
	// shares the read-failure line below the panel.
	const [pathError, setPathError] = useState<string>();
	const [notice, setNotice] = useState<Notice>();
	const [cliPath, setCliPath] = useState("");
	const [configuredPath, setConfiguredPath] = useState("");
	const [revision, recheck] = useState(0);
	const [showDiagnostics, setShowDiagnostics] = useState(false);

	useEffect(() => {
		let disposed = false;
		setChecking(true);
		setError(undefined);
		setNotice(undefined);
		setPathError(undefined);
		void browserNative.dependencies().then((value) => {
			if (disposed) return;
			setStatus(value);
			const stored = value.configuredCliPath ?? "";
			setConfiguredPath(stored);
			// A re-check confirms what it found; the first read is not an action, so it stays silent.
			if (revision > 0) setNotice(describe("rechecked", value));
			// Re-reading must not throw away a path the user is still typing, nor
			// keep one they have just cleared; only a pristine field follows the stored value.
			setCliPath((current) => (current === configuredPath ? stored : current));
			if (!value.ready) setShowDiagnostics(true);
		}).catch((reason) => {
			if (!disposed) setError(String(reason));
		}).finally(() => {
			if (!disposed) setChecking(false);
		});
		return () => { disposed = true; };
	}, [revision]);

	const applyPath = async (nextPath: string | null) => {
		if (pending) return;
		setPending(true);
		setPathError(undefined);
		setNotice(undefined);
		try {
			const updated = await browserNative.configure(nextPath);
			setStatus(updated);
			setCliPath(updated.configuredCliPath ?? "");
			setConfiguredPath(updated.configuredCliPath ?? "");
			setNotice(describe(nextPath ? "customSaved" : "autoRestored", updated));
		} catch (reason) {
			setPathError(String(reason));
		} finally {
			setPending(false);
		}
	};

	const savePath = async (event: FormEvent) => {
		event.preventDefault();
		if (problem) return;
		await applyPath(cliPath.trim() || null);
	};

	const toggle = async (enabled: boolean) => {
		if (pending) return;
		setPending(true);
		setError(undefined);
		setNotice(undefined);
		try {
			setStatus(await browserNative.setEnabled(enabled));
			onSaved();
		} catch (reason) {
			setError(String(reason));
		} finally {
			setPending(false);
		}
	};

	// A row's state is what it is, independent of a request in flight; the result
	// line below the chips is the only place that reports "checking".
	const cliState: { tone: StatusTone; label: string } = !status
		? { tone: checking ? "checking" : "error", label: checking ? t("browser.checkingCli") : t("browser.cliError") }
		: status.cliPath
			? { tone: "ready", label: status.version ? `agent-browser ${status.version}` : t("browser.cliFound") }
			: { tone: "missing", label: t("browser.cliMissing") };

	const kernelState: { tone: StatusTone; label: string } = !status
		? { tone: checking ? "checking" : "error", label: checking ? t("browser.checkingKernel") : t("browser.kernelUnknown") }
		: status.browserInstalled
			? { tone: "ready", label: t("browser.kernelInstalled") }
			: { tone: "missing", label: t("browser.kernelMissing") };

	const capabilityState: { tone: StatusTone; label: string } = !status
		? { tone: checking ? "checking" : "error", label: checking ? t("browser.reading") : t("browser.readFailed") }
		: !status.supported
			? { tone: "error", label: t("browser.unsupported") }
			: status.ready && status.enabled
				? { tone: "ready", label: t("browser.enabled") }
				: status.ready
					? { tone: "idle", label: t("browser.disabled") }
					: { tone: "pending", label: t("browser.dependenciesMissing") };

	const pathDirty = configuredPath !== cliPath.trim();
	const pathIssue = pathProblem(cliPath);
	const problem = pathIssue ? t(`browser.${pathIssue}`) : undefined;
	// Auto-discovery and a manual override resolve to the same file, so the source is
	// what tells them apart: the input stays empty until the user saves an override,
	// and the badge only ever describes what is stored, never what is being typed.
	const custom = !!configuredPath;
	// A failed save keeps the field editable and marks it, so the fix is obvious.
	const pathInvalid = !!problem || !!pathError;
	const resolved = status?.cliPath ? displayPath(status.cliPath) : undefined;
	const resolvedParts = resolved ? splitPath(resolved) : { head: "", tail: "" };
	// The collapsed summary answers "is this healthy?" without expanding anything.
	const summary = checking && !status ? t("browser.checking")
		: !status ? t("browser.checkFailed")
			: status.ready ? `${t("browser.healthy")}${status.version ? ` · agent-browser ${status.version}` : ""}`
				: t("browser.notReady");
	// The result line below the chips reports what the last action did; an ongoing
	// read keeps the previous chips and only the line says "checking".
	const noticeText = notice && (notice.detail ? t("browser.noticeDetail", { action: t(`browser.${notice.action}`), detail: renderMessage(notice.detail) }) : t(`browser.${notice.action}`));
	const resultLine: { tone: StatusTone; text: string } | undefined = (notice && noticeText ? { tone: notice.tone, text: noticeText } : undefined)
		?? (error ? { tone: "error", text: t("browser.readError") }
			: checking ? { tone: "checking", text: t("browser.checking") }
				: undefined);

	return <section className="browser-settings" aria-labelledby="browser-title">
		<div className="settings-group">
			<div className="settings-row browser-toggle-row">
				<div className="settings-row-text">
					<h3 id="browser-title" className="settings-row-title">{t("browser.title")}</h3>
					<span id="browser-enabled-hint" className="settings-row-hint">{t("browser.hint")}</span>
				</div>
				<div className="web-search-toggle">
					<span className="web-search-chip" data-state={capabilityState.tone}><span className="web-search-dot" aria-hidden="true" />{capabilityState.label}</span>
					<label className="switch" title={status?.enabled ? t("browser.disable") : t("browser.enable")}>
						<input id="browser-enabled" type="checkbox" aria-labelledby="browser-title" checked={status?.enabled ?? false} disabled={!status || pending} aria-describedby="browser-enabled-hint" onChange={(event) => void toggle(event.target.checked)} />
						<span className="slider" />
					</label>
				</div>
			</div>
			<div className="settings-row">
				<div className="settings-row-text"><span className="settings-row-title">{t("browser.runtime")}</span><span className="settings-row-hint" role="status">{status?.message ?? (error ? t("browser.readError") : t("browser.loading"))}</span></div>
			</div>
		</div>
		<details className="settings-disclosure" open={showDiagnostics} onToggle={(event) => setShowDiagnostics(event.currentTarget.open)}>
			<summary className="process-disclosure"><DisclosureLabel status={summary}>{t("browser.diagnostics")}</DisclosureLabel></summary>
			<div className="settings-group">
				<div className="settings-row browser-status-row">
					<div className="settings-row-text">
						<span className="settings-row-title">{t("browser.dependencies")}</span>
						<div className="browser-status-chips" aria-live="polite">
							<span className="web-search-chip" data-state={cliState.tone}><span className="web-search-dot" aria-hidden="true" />{cliState.label}</span>
							<span className="web-search-chip" data-state={kernelState.tone}><span className="web-search-dot" aria-hidden="true" />{kernelState.label}</span>
						</div>
						{resultLine && <span className="browser-status-result" data-state={resultLine.tone} role="status">{resultLine.text}</span>}
					</div>
					<div className="browser-status-actions">
						<Button type="button" variant="ghost" size="compact" disabled={pending || checking} onClick={() => recheck((value) => value + 1)}>
							<Icon name="refresh" size={14} />{checking ? t("browser.busy") : t("browser.recheck")}
						</Button>
					</div>
				</div>

				{status && <form className="settings-row is-stacked" onSubmit={(event) => void savePath(event)}>
					<div className="settings-row-text">
						<div className="browser-path-heading">
							<label className="settings-row-title" htmlFor="browser-cli-path">{t("browser.cliPath")}</label>
							<span className="settings-badge" data-tone={custom ? "ok" : undefined}>{custom ? t("browser.custom") : t("browser.automatic")}</span>
							{custom && <Button type="button" variant="ghost" size="compact" disabled={pending} onClick={() => void applyPath(null)}>{t("browser.restore")}</Button>}
						</div>
						{resolved
							? <div className="browser-resolved-path">
								<code className="browser-settings-path" title={resolved}><span className="browser-path-head">{resolvedParts.head}</span><span className="browser-path-tail">{resolvedParts.tail}</span></code>
								<CopyButton text={resolved} label={t("browser.copyExecutable")} iconOnly />
							</div>
							: <span className="settings-row-hint">{t("browser.missingExecutable")}</span>}
					</div>
					<div className="browser-path-row">
						<Input id="browser-cli-path" value={cliPath} disabled={pending} placeholder={t("browser.placeholder")} aria-invalid={pathInvalid || undefined} aria-describedby={pathInvalid ? "browser-cli-path-hint browser-cli-path-error" : "browser-cli-path-hint"} onChange={(event) => { setCliPath(event.target.value); setPathError(undefined); }} />
						<Button type="submit" variant={pathDirty ? "primary" : "secondary"} size="compact" disabled={pending || !pathDirty || !!problem} loading={pending}>{t("browser.savePath")}</Button>
					</div>
					<span id="browser-cli-path-hint" className="settings-row-hint">{t("browser.pathHint")}</span>
					{(problem || pathError) && <span id="browser-cli-path-error" className="browser-path-error" role="alert">{renderMessage(problem ?? pathError)}</span>}
				</form>}

				{status && !status.ready && status.installCommands.length > 0 && <div className="settings-row is-stacked">
					<div className="settings-row-text">
						<span className="settings-row-title">{t("browser.install")}</span>
						<span className="settings-row-hint">{t("browser.installHint")}</span>
					</div>
					<div className="browser-install-commands">
						{status.installCommands.map((command) => <div key={command}>
							<code>{command}</code>
							<CopyButton text={command} label={t("browser.copyInstall")} iconOnly />
						</div>)}
					</div>
				</div>}
			</div>
		</details>

		{error && <div className="browser-settings-error">
			<p className="form-error" role="alert">{renderMessage(error)}</p>
			<Button type="button" variant="ghost" size="compact" disabled={pending || checking} onClick={() => recheck((value) => value + 1)}>{t("browser.reload")}</Button>
		</div>}
	</section>;
}
