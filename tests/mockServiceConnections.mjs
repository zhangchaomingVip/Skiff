// Mirrors native references without persisting any test credential.
export function connectionView(service, relays) {
	if (!service.relayId) return structuredClone(service);
	const relay = relays.find((item) => item.id === service.relayId);
	const connectionError = !relay ? "引用的供应商已不存在，请重新选择连接" : !relay.enabled ? "引用的供应商已停用，请启用供应商或改用独立配置" : !relay.apiKey ? "连接未配置 API Key，请在连接来源中填写" : undefined;
	return { ...structuredClone(service), baseUrl: relay?.baseUrl ?? "", configured: !connectionError, keyHint: connectionError ? "不可用" : `…${relay.apiKey.slice(-4)}`, connectionError };
}

export function saveConnection(input, previous, relays) {
	if (input.relayId) {
		const view = connectionView(input, relays);
		if (view.connectionError) throw new Error(view.connectionError);
		return { relayId: input.relayId, baseUrl: "", configured: true, keyHint: "" };
	}
	if (!input.apiKey && (!previous || previous.relayId)) throw new Error("请填写此服务的 API Key");
	return { relayId: undefined, baseUrl: input.baseUrl, configured: true, keyHint: input.apiKey ? `…${input.apiKey.slice(-4)}` : previous.keyHint };
}
