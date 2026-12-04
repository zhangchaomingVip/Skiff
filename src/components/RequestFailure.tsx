import { renderMessage } from "../i18n/message";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import type { SessionState } from "../chat/types";
import { classifyProviderFailure } from "../chat/modelOffers";
import { ProcessDisclosure } from "./ProcessDisclosure";
import { ToolDetailSection, ToolDetailText } from "./ToolDetailSection";
import { Button } from "./ui";

type Retry = NonNullable<SessionState["retryAttempts"]>[number];

function reason(error: string): string {
	switch (classifyProviderFailure(error)) {
		case "timeout": return uiI18n.t("shellContent:requestTimedOut");
		case "network": return uiI18n.t("shellContent:connectionInterrupted");
		case "rate_limit": return uiI18n.t("shellContent:rateLimitReached");
		case "unauthorized": return uiI18n.t("shellContent:authenticationFailed");
		case "server": return uiI18n.t("shellContent:serverBusy");
		default: return uiI18n.t("shellContent:requestFailed");
	}
}

/** Keep raw provider details available during backoff, after stopping and in history. */
export function RequestFailure({ error, retry, onRetry, disabled = false }: { error: string; retry?: Retry; onRetry?: () => void; disabled?: boolean }) {
	useTranslation("shellContent");
	const status = retry?.status ?? "failed";
	const action = { retrying: uiI18n.t("shellContent:reconnecting"), retried: uiI18n.t("shellContent:retried"), recovered: uiI18n.t("shellContent:recovered"), failed: uiI18n.t("shellContent:retryUnsuccessful"), cancelled: uiI18n.t("shellContent:retryStopped") }[status];
	const label = retry ? uiI18n.t("shellMessages:retryProgress", { reason: reason(error), action, attempt: retry.attempt, total: retry.maxAttempts }) : uiI18n.t("shellContent:requestFailed");
	let details: Record<string, unknown> = {};
	try {
		const start = error.indexOf("{");
		if (start >= 0) {
			const value = JSON.parse(error.slice(start));
			if (value && typeof value === "object") details = value.error && typeof value.error === "object" ? value.error : value;
		}
	} catch { /* Non-JSON errors remain readable in the original response below. */ }
	const httpStatus = error.match(/\b[45]\d\d\b/)?.[0];
	const fields = [
		[uiI18n.t("shellContent:httpStatus"), httpStatus],
		[uiI18n.t("shellContent:errorType"), details.type],
		[uiI18n.t("shellContent:errorCode"), details.code],
		["Request ID", details.request_id ?? details.requestId],
		["Message ID", details.message_id ?? details.messageId],
	].filter((field): field is [string, string] => typeof field[1] === "string" && !!field[1]);
	return <div className={retry ? "retry-progress" : "request-failure"}>
		<ProcessDisclosure className="request-error" icon={status === "retrying" ? "wifi" : "alert"} label={label}>
			<div className="tool-content request-error-content">
				{fields.length > 0 && <dl className="request-error-fields">{fields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
				<ToolDetailSection title={uiI18n.t("shellContent:errorDetails")} copy={{ text: error, label: uiI18n.t("shellContent:copyError") }}><ToolDetailText text={renderMessage(error)} /></ToolDetailSection>
			</div>
		</ProcessDisclosure>
		{onRetry && <Button size="compact" disabled={disabled} onClick={onRetry}>{uiI18n.t("shellContent:retry")}</Button>}
	</div>;
}
