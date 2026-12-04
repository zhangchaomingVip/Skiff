import { renderMessage } from "../i18n/message";
import { useTranslation } from "../i18n/react";
import { useEffect, useRef, useState } from "react";
import type { BatchOperation, RelayBatchPreview } from "../chat/settingsManagement";
import { Button, Dialog } from "./ui";

export function ProviderBatchDialog({ operation, ids, linkedServices = [], initialImpact, onPreview, onCommit, pending, error, onClose }: {
	linkedServices?: string[];
	operation: BatchOperation; ids: string[]; initialImpact: Omit<RelayBatchPreview, "token">;
	onPreview: (ids: string[]) => Promise<RelayBatchPreview>;
	onCommit: (ids: string[], operation: BatchOperation, token: string) => Promise<boolean>;
	pending: boolean; error?: string; onClose: () => void;
}) {
	const { t, i18n } = useTranslation("connections");
	const joinNames = (names: string[]) => names.join(i18n.resolvedLanguage === "en" ? ", " : "、");
	const [preview, setPreview] = useState<RelayBatchPreview>();
	const [previewError, setPreviewError] = useState<string>();
	const [loading, setLoading] = useState(true);
	const [busy, setBusy] = useState(false);
	const inFlight = useRef(false);
	const cancel = useRef<HTMLButtonElement>(null);
	const [revision, setRevision] = useState(0);
	useEffect(() => {
		let disposed = false; setLoading(true); setPreview(undefined); setPreviewError(undefined);
		void onPreview(ids).then((value) => { if (!disposed) setPreview(value); }).catch((cause) => { if (!disposed) setPreviewError(String(cause)); }).finally(() => { if (!disposed) setLoading(false); });
		return () => { disposed = true; };
	}, [ids, revision]);
	const impact = preview ?? initialImpact;
	const title = operation === "delete" ? t("batch.delete") : operation === "enable" ? t("batch.enable") : t("batch.disable");
	const locked = busy || pending;
	return <Dialog aria-label={title} className="project-dialog" initialFocus={cancel} pending={locked} onClose={() => { if (!locked) onClose(); }}>
		<h2>{title}</h2>
		<p>{t("batch.selected", { count: ids.length, names: joinNames(impact.names) })}</p>
		{operation !== "enable" && <p>{t(operation === "delete" ? "batch.deleteImpact" : "batch.disableImpact", { count: impact.modelCount })}</p>}
		{!!linkedServices.length && <p>{t(operation === "delete" ? "batch.unlink" : "batch.services", { services: joinNames(linkedServices) })}</p>}
		{loading && <p role="status">{t("batch.loading")}</p>}
		{(previewError || error) && <p className="form-error" role="alert">{renderMessage(previewError || error)}</p>}
		<div className="dialog-actions">
			<Button ref={cancel} disabled={locked} onClick={onClose}>{t("batch.cancel")}</Button>
			{previewError && <Button disabled={locked || loading} onClick={() => setRevision((value) => value + 1)}>{t("batch.reload")}</Button>}
			<Button variant={operation === "delete" ? "danger" : "primary"} disabled={locked || loading || !preview || operation === "delete" && !!linkedServices.length} onClick={() => {
				if (inFlight.current || !preview) return; inFlight.current = true; setBusy(true);
				void onCommit(ids, operation, preview.token).then((success) => { if (!success) setRevision((value) => value + 1); }).finally(() => { inFlight.current = false; setBusy(false); });
			}}>{locked ? t("batch.submitting") : t("batch.confirm")}</Button>
		</div>
	</Dialog>;
}
