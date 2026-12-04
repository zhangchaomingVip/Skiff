import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useState } from "react";
import { designCanvasLabel, type DesignCanvas } from "../workbench/designCanvases";
import type { GenerationAsset } from "../workbench/useGenerationStudio";
import { Icon } from "./Icon";
import { Button, Dialog, IconButton } from "./ui";

/** Re-groups one work without touching its file. Empty target is ungrouped. */
export function MoveAssetDialog({ asset, canvases, onMove, onClose }: {
	asset: GenerationAsset;
	canvases: DesignCanvas[];
	onMove: (canvasId: string) => void;
	onClose: () => void;
}) {
	useTranslation("interactionContent");
	const [target, setTarget] = useState(asset.canvasId ?? "");
	const options = [{ id: "", name: uiI18n.t("interactionContent:earlierWorks") }, ...canvases.map((canvas) => ({ id: canvas.id, name: designCanvasLabel(canvas) }))];
	const canMove = options.some((option) => option.id === target);
	return <Dialog className="project-dialog move-asset-dialog" aria-label={uiI18n.t("interactionContent:moveToChat")} onClose={onClose}>
		<div className="dialog-heading"><h2>{uiI18n.t("interactionContent:moveToChat")}</h2><IconButton aria-label={uiI18n.t("interactionContent:closeMoveToChat")} onClick={onClose}><Icon name="close" /></IconButton></div>
		<p>{uiI18n.t("interactionContent:chooseAChatForThisWorkTheOriginalFile")}</p>
		<div className="move-asset-options" role="radiogroup" aria-label={uiI18n.t("interactionContent:destinationChat")}>
			{options.map((option) => <button key={option.id || "ungrouped"} type="button" role="radio" aria-checked={target === option.id} className="move-asset-option" onClick={() => setTarget(option.id)}>
				<Icon name={option.id ? "layers" : "archive"} size={15} />
				<span>{option.name}</span>
				{target === option.id && <Icon name="check" size={14} />}
			</button>)}
		</div>
		<div className="dialog-actions"><Button onClick={onClose}>{uiI18n.t("interactionContent:cancel")}</Button><Button variant="primary" aria-label={uiI18n.t("interactionContent:confirmMoveToChat")} disabled={!canMove} onClick={() => { if (canMove) { onMove(target); onClose(); } }}>{uiI18n.t("interactionContent:move")}</Button></div>
	</Dialog>;
}
