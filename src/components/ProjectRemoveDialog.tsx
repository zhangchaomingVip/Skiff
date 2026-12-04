import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useState } from "react";
import { Dialog, IconButton, Button } from "./ui";
import { Icon } from "./Icon";

/**
 * Removing a project has two very different meanings, so both are offered in
 * one dialog: hiding keeps chats and drafts for a later re-add, permanent
 * deletion also removes the pi session files from disk.
 */
export function ProjectRemoveDialog({ name, chatCount, sessionCount, onHide, onPurge, onClose }: {
	name: string;
	chatCount: number;
	sessionCount: number;
	onHide: () => void;
	onPurge: () => void;
	onClose: () => void;
}) {
	useTranslation("interactionContent");
	const [confirming, setConfirming] = useState(false);
	const title = confirming ? uiI18n.t("interactionContent:permanentlyDeleteProject") : uiI18n.t("interactionContent:removeProject");
	return <Dialog onClose={onClose} className="project-dialog" aria-label={title}>
		<div className="dialog-heading"><h2>{title}</h2><IconButton aria-label={uiI18n.t("interactionContent:closeProjectRemoval")} onClick={onClose}><Icon name="close" /></IconButton></div>
		{confirming
			? <p>{uiI18n.t("interactionMessages:purgeProject", { name, count: chatCount, files: sessionCount ? uiI18n.t("interactionMessages:purgeFiles", { count: sessionCount }) : "" })}</p>
			: <>
				<p>{uiI18n.t("interactionMessages:hideProject", { name, count: chatCount })}</p>
				<p>{uiI18n.t("interactionContent:permanentlyDeleteRemovesTheProjectAndItsChatsIncluding")}</p>
			</>}
		<div className="dialog-actions">
			{/* Keys keep React from reusing a button across steps, which would
			    animate a primary blue button into the red danger one. */}
			{confirming
				? <><Button key="back" onClick={() => setConfirming(false)}>{uiI18n.t("interactionContent:back")}</Button><Button key="purge" variant="danger" aria-label={uiI18n.t("interactionContent:confirmPermanentDeletion")} onClick={() => { onPurge(); onClose(); }}>{uiI18n.t("interactionContent:confirmPermanentDeletion")}</Button></>
				: <><Button key="cancel" aria-label={uiI18n.t("interactionContent:cancelProjectRemoval")} onClick={onClose}>{uiI18n.t("interactionContent:cancel")}</Button><Button key="hide" variant="primary" aria-label={uiI18n.t("interactionContent:hideProject")} onClick={() => { onHide(); onClose(); }}>{uiI18n.t("interactionContent:hide")}</Button><Button key="delete" variant="danger" aria-label={uiI18n.t("interactionContent:permanentlyDeleteProject")} onClick={() => setConfirming(true)}>{uiI18n.t("interactionContent:permanentlyDelete")}</Button></>}
		</div>
	</Dialog>;
}
