import { useTranslation } from "../i18n/react";
import { renderMessage } from "../i18n/message";
import { Icon } from "./Icon";
import type { VoyageMetrics } from "../chat/useVoyageMetrics";

/** Show actionable notices without a persistent status bar below the composer. */
export function ContextUsage({ metrics, notice }: { notice?: string; metrics: VoyageMetrics }) {
	useTranslation();
	if (!notice && !metrics.reminder) return null;
	return <div className={`voyage voyage-${metrics.pressure} voyage-${metrics.activity}`}>
		{notice && <span className="model-status-notice" role="status">{renderMessage(notice)}</span>}
		{metrics.reminder && <p className="voyage-context-reminder" role="status" aria-live="polite" aria-atomic="true"><Icon name="info" /><span>{renderMessage(metrics.reminder)}</span></p>}
	</div>;
}
