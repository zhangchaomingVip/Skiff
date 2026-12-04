import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
/** Reasoning is process material, visually separate from the assistant's answer. */
export function ThinkingContent({ text, showLabel = true }: { text: string; showLabel?: boolean }) {
	useTranslation("shellContent");
	return <div className="thinking-note">{showLabel && <span className="thinking-note-label">{uiI18n.t("shellContent:reasoning")}</span>}<pre>{text || uiI18n.t("shellContent:thinkingItThrough")}</pre></div>;
}
