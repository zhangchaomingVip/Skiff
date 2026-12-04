import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useContext } from "react";
import { LiveTurnContext } from "../chat/liveTurnContext";
import { formatDuration } from "../chat/usage";

/** Only this label consumes clock updates; message bodies remain memoized. */
export function TurnSummary({ turnId, durationMs, steps }: { turnId: string; durationMs?: number; steps: number }) {
	useTranslation("details");
	const liveTurn = useContext(LiveTurnContext);
	const duration = liveTurn?.turnId === turnId ? liveTurn.durationMs : durationMs;
	return <span className="turn-summary">{duration !== undefined ? uiI18n.t("details:elapsed", { duration: formatDuration(duration), separator: steps > 0 ? " · " : "" }) : ""}{steps > 0 ? uiI18n.t("details:steps", { count: steps }) : ""}</span>;
}
