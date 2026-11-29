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
	const relay = relays.find((item) => item.id === value.relayId);
	const id = `${kind}-service`;
	return <>
		<div className="settings-row is-stacked">
			<label htmlFor={`${id}-connection`} className="settings-row-title">连接方式</label>
			<Select id={`${id}-connection`} value={value.relayId ?? ""} onChange={(event) => {
				const selected = relays.find((item) => item.id === event.target.value);
				onChange({ relayId: selected?.id, baseUrl: selected?.baseUrl ?? value.baseUrl, apiKey: "" });
			}}>
				<option value="">独立配置地址与密钥</option>
				{value.relayId && !relay && <option value={value.relayId}>引用的供应商已不存在</option>}
				{relays.map((item) => <option key={item.id} value={item.id} disabled={!item.enabled}>引用供应商：{item.name}{!item.enabled ? "（已停用）" : ""}</option>)}
			</Select>
			<span className="settings-row-hint">引用供应商可共用地址与密钥，修改后对新任务生效。需要不同的连接时选择独立配置。</span>
		</div>
		{value.relayId ? <div className="settings-row is-stacked">
			<span className="settings-row-title">{relay?.name ?? "连接不可用"}</span>
			<span className="settings-row-hint">{relay?.baseUrl}</span>
			{(!relay || !relay.enabled) && <span className="form-error" role="alert">请重新选择可用供应商或使用独立配置。</span>}
			<span className="settings-row-hint">{kind === "image" ? "供应商需支持 OpenAI Images 接口；图片模型与尺寸单独配置。" : "供应商需支持 Muse 视频接口；视频模型与参考图能力单独配置。"}停用供应商后，此服务也将不可用。</span>
		</div> : <>
			<div className="settings-row is-stacked"><label htmlFor={`${id}-url`} className="settings-row-title">API 地址</label><Input id={`${id}-url`} required type="url" placeholder="https://api.example.com/v1" value={value.baseUrl} onChange={(event) => onChange({ baseUrl: event.target.value })} /><span className="settings-row-hint">填写 API 根地址，不包含 {kind === "image" ? "/images/generations" : "/videos"}。</span></div>
			<div className="settings-row is-stacked"><label htmlFor={`${id}-key`} className="settings-row-title">API Key</label><Input id={`${id}-key`} type="password" autoComplete="new-password" required={!hasSavedKey} value={value.apiKey ?? ""} placeholder={hasSavedKey ? "已保存，留空保留原 Key" : "填写此服务的 API Key"} onChange={(event) => onChange({ apiKey: event.target.value })} /><span className="settings-row-hint">Key 在本机加密保存。保存配置不会发起生成或消耗额度。</span></div>
		</>}
	</>;
}
