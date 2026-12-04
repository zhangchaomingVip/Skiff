import { renderMessage } from "../i18n/message";
import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useState } from "react";
import { Button, Dialog, Input, Select, TextArea } from "./ui";
import { dialogExpired, type DialogReply, type ExtensionDialog as Request } from "../chat/interactions";

export function ExtensionDialog({ request, onReply, onReconnect, onDefer }: { request: Request; onReply: (id: string, reply: DialogReply) => Promise<boolean>; onReconnect: () => void; onDefer: () => void }) {
	useTranslation("interactionContent");
	const [value, setValue] = useState(request.method === "select" ? request.options?.[0] ?? "" : request.prefill ?? "");
	const [pending, setPending] = useState(false);
	const [answers, setAnswers] = useState<Record<string, string>>({});
	useEffect(() => { if (dialogExpired(request)) void onReply(request.id, { cancelled: true }); }, [request.id, request.expiresAt, onReply]);
	const send = async (reply: DialogReply) => {
		if (pending || request.sending) return;
		setPending(true);
		try { await onReply(request.id, reply); } finally { setPending(false); }
	};
	return <Dialog className="extension-dialog" aria-label={renderMessage(request.title)} pending={pending || request.sending} onClose={() => void send({ cancelled: true })} returnFocusSelector=".composer-input">
		<h2>{renderMessage(request.title)}</h2>
		{request.message && <p>{renderMessage(request.message)}</p>}
		{request.method === "select" && <Select aria-label={uiI18n.t("interactionContent:chooseAnOption")} value={value} onChange={(event) => setValue(event.target.value)} disabled={pending || request.sending}>{request.options?.map((option, index) => <option key={index} value={option}>{renderMessage(request.optionLabels?.[option] ?? option)}</option>)}</Select>}
		{request.questions?.map(question => <label key={question.id}>{question.question}{question.options.length > 0 && <Select aria-label={uiI18n.t("interactionMessages:options", { question: question.question })} value={answers[question.id] ?? ""} onChange={event => setAnswers(previous => ({ ...previous, [question.id]: event.target.value }))} disabled={pending || request.sending}><option value="">{uiI18n.t("interactionContent:chooseOrEnterAnAnswer")}</option>{question.options.map(option => <option key={option} value={option}>{option}</option>)}</Select>}<Input type={question.secret ? "password" : "text"} aria-label={question.question} value={answers[question.id] ?? ""} onChange={event => setAnswers(previous => ({ ...previous, [question.id]: event.target.value }))} disabled={pending || request.sending} /></label>)}
		{request.method === "input" && !request.questions && <Input aria-label={uiI18n.t("interactionContent:extensionInput")} placeholder={request.placeholder} value={value} onChange={(event) => setValue(event.target.value)} disabled={pending || request.sending} />}
		{request.method === "editor" && <TextArea aria-label={uiI18n.t("interactionContent:extensionEditor")} rows={8} placeholder={request.placeholder} value={value} onChange={(event) => setValue(event.target.value)} disabled={pending || request.sending} />}
		{request.error && <><p role="alert">{renderMessage(request.error)}</p><Button onClick={onReconnect}>{uiI18n.t("interactionContent:reconnect")}</Button></>}
		<div className="extension-actions"><Button variant="ghost" disabled={pending || request.sending} onClick={onDefer}>{uiI18n.t("interactionContent:handleLater")}</Button><Button disabled={pending || request.sending} onClick={() => void send({ cancelled: true })}>{uiI18n.t("interactionContent:cancel")}</Button>{request.method === "confirm" && <Button disabled={pending || request.sending} onClick={() => void send({ confirmed: false })}>{uiI18n.t("interactionContent:no")}</Button>}<Button variant="primary" disabled={pending || request.sending || (request.method === "select" && !request.options?.length)} onClick={() => void send(request.questions ? { answers: Object.fromEntries(request.questions.map(q => [q.id, { answers: [answers[q.id] ?? ""] }])) } : request.method === "confirm" ? { confirmed: true } : { value })}>{request.method === "confirm" ? uiI18n.t("interactionContent:yes") : uiI18n.t("interactionContent:submit")}</Button></div>
	</Dialog>;
}
