import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { Icon } from "./Icon";
import { IconButton } from "./ui";

export function TreeExpansionActions({ disabled, expanding, onExpand, onCollapse }: { disabled?: boolean; expanding?: boolean; onExpand: () => void; onCollapse: () => void }) {
	useTranslation("shellContent");
	return <>
		<IconButton size="compact" variant="ghost" aria-label={uiI18n.t("shellContent:expandAll")} title={uiI18n.t("shellContent:expandAll")} disabled={disabled} loading={expanding} onClick={onExpand}>{!expanding && <Icon name="expandAll" />}</IconButton>
		<IconButton size="compact" variant="ghost" aria-label={uiI18n.t("shellContent:collapseAll")} title={uiI18n.t("shellContent:collapseAll")} disabled={disabled} onClick={onCollapse}><Icon name="collapseAll" /></IconButton>
	</>;
}
