import { useTranslation } from "../i18n/react";
import type { RelaySpec } from "../chat/useProviders";
import { Input, Select } from "./ui";

type ConnectionInput = { relayId?: string | null; baseUrl: string; apiKey?: string };

/** A reference carries only the provider ID. Its key is resolved by Rust. */
export function ServiceConnectionFields({ kind, value, relays, hasSavedKey, onChange }: {
	kind: "image" | "video";
	value: ConnectionInput;
	relays: RelaySpec[];
	hasSavedKey: boolean;
	onChange: (value: Partial<ConnectionInput>) => void;
}) {
	const { t } = useTranslation("connections");
	const relay = relays.find((item) => item.id === value.relayId);
	const id = `${kind}-service`;
	return <>
		<div className="settings-row is-stacked">
			<label htmlFor={`${id}-connection`} className="settings-row-title">{t("service.connection")}</label>
			<Select id={`${id}-connection`} value={value.relayId ?? ""} onChange={(event) => {
				const selected = relays.find((item) => item.id === event.target.value);
				onChange({ relayId: selected?.id, baseUrl: selected?.baseUrl ?? value.baseUrl, apiKey: "" });
			}}>
				<option value="">{t("service.independent")}</option>
				{value.relayId && !relay && <option value={value.relayId}>{t("service.missing")}</option>}
				{relays.map((item) => <option key={item.id} value={item.id} disabled={!item.enabled}>{t(item.enabled ? "service.reference" : "service.referenceDisabled", { name: item.name })}</option>)}
			</Select>
			<span className="settings-row-hint">{t("service.hint")}</span>
		</div>
		{value.relayId ? <div className="settings-row is-stacked">
			<span className="settings-row-title">{relay?.name ?? t("service.unavailable")}</span>
			<span className="settings-row-hint">{relay?.baseUrl}</span>
			{(!relay || !relay.enabled) && <span className="form-error" role="alert">{t("service.choose")}</span>}
			<span className="settings-row-hint">{t(kind === "image" ? "service.imageHint" : "service.videoHint")}</span>
		</div> : <>
			<div className="settings-row is-stacked"><label htmlFor={`${id}-url`} className="settings-row-title">{t("service.url")}</label><Input id={`${id}-url`} required type="url" placeholder="https://api.example.com/v1" value={value.baseUrl} onChange={(event) => onChange({ baseUrl: event.target.value })} /><span className="settings-row-hint">{t("service.urlHint", { path: kind === "image" ? "/images/generations" : "/videos" })}</span></div>
			<div className="settings-row is-stacked"><label htmlFor={`${id}-key`} className="settings-row-title">API Key</label><Input id={`${id}-key`} type="password" autoComplete="new-password" required={!hasSavedKey} value={value.apiKey ?? ""} placeholder={hasSavedKey ? t("service.keepKey") : t("service.key")} onChange={(event) => onChange({ apiKey: event.target.value })} /><span className="settings-row-hint">{t("service.keyHint")}</span></div>
		</>}
	</>;
}
