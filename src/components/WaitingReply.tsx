import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useTurnElapsed } from "../chat/useTurnElapsed";
import { ProcessRow } from "./ProcessDisclosure";

/** Display-only assistant row while pi has not created its first reply. */
export function WaitingReply({ turnId, startedAt }: { turnId: string; startedAt?: number }) {
	useTranslation("shellContent");
	const elapsed = useTurnElapsed(true, startedAt);
	return <article className="msg assistant waiting-reply" data-waiting-turn={turnId} aria-label={uiI18n.t("shellContent:skiffsMessage")}>
		<div className="message-segment"><div className="msg-body"><ProcessRow label={<span className="process-count-label">{elapsed}</span>} /></div></div>
	</article>;
}
