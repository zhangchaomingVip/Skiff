import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useRef, useState } from "react";
import { maxCanvasNameLength } from "../workbench/designCanvases";
import { Icon } from "./Icon";
import { Button, Dialog, IconButton, Input } from "./ui";

/** Shared naming step for creating and renaming a canvas. */
export function CanvasNameDialog({ title, initial = "", confirmText, onConfirm, onClose }: {
	title: string;
	initial?: string;
	confirmText: string;
	onConfirm: (name: string) => void;
	onClose: () => void;
}) {
	useTranslation("shellContent");
	const [name, setName] = useState(initial);
	const input = useRef<HTMLInputElement>(null);
	const valid = name.trim().length > 0;
	return <Dialog className="project-dialog canvas-name-dialog" aria-label={title} initialFocus={input} onClose={onClose}>
		<form onSubmit={(event) => { event.preventDefault(); if (!valid) return; onConfirm(name.trim()); onClose(); }}>
			<div className="dialog-heading"><h2>{title}</h2><IconButton aria-label={uiI18n.t("shellContent:closeChatNaming")} onClick={onClose}><Icon name="close" /></IconButton></div>
			<p>{uiI18n.t("shellContent:giveThisChatARecognizableNameItsWorksWill")}</p>
			<label className="canvas-name-field"><span>{uiI18n.t("shellContent:chatName")}</span><Input ref={input} value={name} maxLength={maxCanvasNameLength} aria-label={uiI18n.t("shellContent:chatName")} placeholder={uiI18n.t("shellContent:forExampleSummerShortFilm")} onChange={(event) => setName(event.target.value)} /></label>
			<div className="dialog-actions"><Button type="submit" variant="primary" disabled={!valid} aria-label={confirmText}>{confirmText}</Button></div>
		</form>
	</Dialog>;
}
