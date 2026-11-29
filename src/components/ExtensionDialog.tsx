import { useEffect, useState } from "react";
import { Button, Dialog, Input, Select, TextArea } from "./ui";
import { dialogExpired, type DialogReply, type ExtensionDialog as Request } from "../chat/interactions";

export function ExtensionDialog({ request, onReply, onReconnect, onDefer }: { request: Request; onReply: (id: string, reply: DialogReply) => Promise<boolean>; onReconnect: () => void; onDefer: () => void }) {
	const [value, setValue] = useState(request.method === "select" ? request.options?.[0] ?? "" : request.prefill ?? "");
	const [pending, setPending] = useState(false);
	const [answers, setAnswers] = useState<Record<string, string>>({});
	useEffect(() => { if (dialogExpired(request)) void onReply(request.id, { cancelled: true }); }, [request.id, request.expiresAt, onReply]);
	const send = async (reply: DialogReply) => {
		if (pending || request.sending) return;
		setPending(true);
		try { await onReply(request.id, reply); } finally { setPending(false); }
	};
	return <Dialog className="extension-dialog" aria-label={request.title} pending={pending || request.sending} onClose={() => void send({ cancelled: true })} returnFocusSelector=".composer-input">
		<h2>{request.title}</h2>
		{request.message && <p>{request.message}</p>}
		{request.method === "select" && <Select aria-label="选择选项" value={value} onChange={(event) => setValue(event.target.value)} disabled={pending || request.sending}>{request.options?.map((option, index) => <option key={index} value={option}>{option}</option>)}</Select>}
		{request.questions?.map(question => <label key={question.id}>{question.question}{question.options.length > 0 && <Select aria-label={`${question.question} 选项`} value={answers[question.id] ?? ""} onChange={event => setAnswers(previous => ({ ...previous, [question.id]: event.target.value }))} disabled={pending || request.sending}><option value="">请选择或填写</option>{question.options.map(option => <option key={option} value={option}>{option}</option>)}</Select>}<Input type={question.secret ? "password" : "text"} aria-label={question.question} value={answers[question.id] ?? ""} onChange={event => setAnswers(previous => ({ ...previous, [question.id]: event.target.value }))} disabled={pending || request.sending} /></label>)}
		{request.method === "input" && !request.questions && <Input aria-label="扩展输入" placeholder={request.placeholder} value={value} onChange={(event) => setValue(event.target.value)} disabled={pending || request.sending} />}
		{request.method === "editor" && <TextArea aria-label="扩展编辑器" rows={8} placeholder={request.placeholder} value={value} onChange={(event) => setValue(event.target.value)} disabled={pending || request.sending} />}
		{request.error && <><p role="alert">{request.error}</p><Button onClick={onReconnect}>重新连接</Button></>}
		<div className="extension-actions"><Button variant="ghost" disabled={pending || request.sending} onClick={onDefer}>稍后处理</Button><Button disabled={pending || request.sending} onClick={() => void send({ cancelled: true })}>取消</Button>{request.method === "confirm" && <Button disabled={pending || request.sending} onClick={() => void send({ confirmed: false })}>否</Button>}<Button variant="primary" disabled={pending || request.sending || (request.method === "select" && !request.options?.length)} onClick={() => void send(request.questions ? { answers: Object.fromEntries(request.questions.map(q => [q.id, { answers: [answers[q.id] ?? ""] }])) } : request.method === "confirm" ? { confirmed: true } : { value })}>{request.method === "confirm" ? "是" : "提交"}</Button></div>
	</Dialog>;
}
