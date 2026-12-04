import { Dialog, IconButton, Button } from "./ui";
import { useRef } from "react";
import { Icon } from "./Icon";
import { useTranslation } from "../i18n/react";

export function ConfirmDialog({ title, description, onConfirm, onClose, confirmText }: { title: string; description: string; onConfirm: () => void; onClose: () => void; confirmText?: string }) {
	const { t } = useTranslation("common");
	const deleting = confirmText === undefined;
	const action = confirmText ?? t("confirmDelete");
	const cancel = useRef<HTMLButtonElement>(null);
	return <Dialog onClose={onClose} initialFocus={cancel} className="project-dialog"  aria-label={title} >
			<div className="dialog-heading"><h2>{title}</h2><IconButton aria-label={t(deleting ? "closeDelete" : "closeConfirm")} onClick={onClose}><Icon name="close" /></IconButton></div>
		<p>{description}</p>
		<div className="dialog-actions"><Button ref={cancel} aria-label={t(deleting ? "cancelDelete" : "cancel")} onClick={onClose}>{t("cancel")}</Button><Button variant="danger" aria-label={action} onClick={() => { onConfirm(); onClose(); }}>{action}</Button></div>
	</Dialog>;
}
