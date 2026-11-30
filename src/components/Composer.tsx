import { useModelContext } from "../chat/modelContext";
import type { Delivery } from "../chat/interactions";
import { TextArea, IconButton, Button } from "./ui";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ImageAttachment, ModelInfo } from "../chat/types";
import { readImages } from "../chat/images";
import { appendTextFiles, readTextFiles, type TextAttachment } from "../chat/textAttachments";
import { isWordFile } from "../chat/wordAttachments";
import { ModelMenu } from "./ModelMenu";
import { HarnessPicker } from "./HarnessPicker";
import { CodexPermissionPicker } from "./CodexPermissionPicker";
import { Icon } from "./Icon";
import { ImageLightbox } from "./ImagePreview";
import type { PiCommand } from "../chat/usePiSession";
import type { DraftAttachment } from "../chat/drafts";

const IMAGE_CAPABILITY_ERROR = "当前模型未启用图片输入，请在模型配置中确认视觉能力或切换模型。";

/** Message composer: Enter sends, Shift+Enter inserts a newline. */
export function Composer({
	disabled,
	allowQueue = true,
	allowSteer = false,
	allowModelSelection = true,
	allowImages = true,
	allowCommands = true,
	streaming,
	stopping = false,
	onSend,
	onAbort,
	text,
	onTextChange,
	models,
	model,
	onSelectModel,
	connected,
	modelDisabled,
	thinkingLevel,
	thinkingLevels,
	onThinkingLevel,
	focusSignal,
	restoredImages,
	restoredFiles,
	editing,
	onCancelEdit,
	getCommands,
	onAttachmentsChange,
	recoveryNotice,
	missingAttachments = [],
	onRemoveMissing,
}: {
	missingAttachments?: Pick<DraftAttachment, "id" | "name">[];
	onRemoveMissing?: (id: string) => void;
	recoveryNotice?: string;
	allowQueue?: boolean;
	allowSteer?: boolean;
	allowModelSelection?: boolean;
	allowImages?: boolean;
	allowCommands?: boolean;
	disabled: boolean;
	streaming: boolean;
	stopping?: boolean;
	onSend: (text: string, images?: ImageAttachment[], delivery?: Delivery) => Promise<boolean>;
	onAbort: () => void;
	text: string;
	onTextChange: (text: string) => void;
	models: ModelInfo[];
	model?: ModelInfo;
	onSelectModel: (model: ModelInfo) => void;
	connected: boolean;
	modelDisabled: boolean;
	thinkingLevel?: string;
	thinkingLevels: string[];
	onThinkingLevel: (level: string) => void;
	focusSignal: number;
	restoredImages: ImageAttachment[];
	restoredFiles: TextAttachment[];
	editing: boolean;
	onCancelEdit: () => void;
	getCommands: () => Promise<PiCommand[]>;
	onAttachmentsChange?: (images: ImageAttachment[], files: TextAttachment[], replacementId?: string) => void;
}) {
	const { configurationHint, permissions } = useModelContext();
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const sendingRef = useRef(false);
	const textRef = useRef(text);
	textRef.current = text;
	const fileRef = useRef<HTMLInputElement>(null);
	const replacementRef = useRef<string>();
	const [images, setImages] = useState<ImageAttachment[]>([]);
	const [files, setFiles] = useState<TextAttachment[]>([]);
	const [previewImage, setPreviewImage] = useState<ImageAttachment>();
	const attachmentsRef = useRef({ images, files }); attachmentsRef.current = { images, files };
	const updateAttachments = (nextImages: ImageAttachment[], nextFiles: TextAttachment[], replacementId?: string) => {
		attachmentsRef.current = { images: nextImages, files: nextFiles };
		setImages(nextImages); setFiles(nextFiles); onAttachmentsChange?.(nextImages, nextFiles, replacementId);
	};
	const [commands, setCommands] = useState<{ name: string; description?: string }[]>([]);
	const [commandError, setCommandError] = useState(false);
	const [menuDismissed, setMenuDismissed] = useState(false);
	const [activeOption, setActiveOption] = useState(0);
	const slash = allowCommands ? /^\/([^\s]*)$/.exec(text) : null;
	const mention = /(?:^|\s)@([^\n]*)$/.exec(text);
	const options = commands.filter((command) => command.name.toLowerCase().includes(slash?.[1].toLowerCase() ?? ""));
	const menuOpen = !menuDismissed && !!(slash || mention);
	useEffect(() => { setMenuDismissed(false); setActiveOption(0); }, [text]);
	useEffect(() => { setImages(restoredImages); setFiles(restoredFiles); }, [restoredImages, restoredFiles]);
	useEffect(() => { if (focusSignal) inputRef.current?.focus(); }, [focusSignal]);
	useEffect(() => {
		let cancelled = false;
		if (connected) void getCommands().then((items) => { if (!cancelled) { setCommands(items); setCommandError(false); } }).catch(() => { if (!cancelled) setCommandError(true); });
		return () => { cancelled = true; };
	}, [connected, getCommands]);
	useEffect(() => {
		const focus = (event: globalThis.KeyboardEvent) => { if (!event.isComposing && event.keyCode !== 229 && !document.querySelector("dialog[open]") && event.ctrlKey && event.key.toLowerCase() === "k") { event.preventDefault(); inputRef.current?.focus(); } };
		window.addEventListener("keydown", focus);
		return () => window.removeEventListener("keydown", focus);
	}, []);
	const [imageError, setImageError] = useState<string>();
	const [reading, setReading] = useState(false);
	const addingRef = useRef(false);
	const canUseImages = allowImages && (model?.input?.includes("image") ?? false);
	const imageCapabilityError = allowImages ? IMAGE_CAPABILITY_ERROR : "当前引擎暂不支持图片附件，请移除图片，或使用文本、Word 文件。";
	const hasContent = !!text.trim() || images.length > 0 || files.length > 0;
	useEffect(() => { setImageError(undefined); }, [model?.provider, model?.id, canUseImages]);
	const pickAttachments = (replacementId?: string) => { replacementRef.current = replacementId; fileRef.current?.click(); };
	const addAttachments = async (selected: File[], replacementId?: string) => {
		if (!selected.length || addingRef.current || sendingRef.current ) return;
		addingRef.current = true; setReading(true); setImageError(undefined);
		try {
			if (replacementId && selected.length !== 1) throw new Error("请为需要重新添加的附件选择一个文件。");
			const imageFiles = selected.filter((file) => !isWordFile(file) && file.type.startsWith("image/"));
			const textFiles = selected.filter((file) => isWordFile(file) || !file.type.startsWith("image/"));
			const [addedImages, addedFiles] = await Promise.all([readImages(imageFiles, images.length), readTextFiles(textFiles, files.length)]);
			updateAttachments([...attachmentsRef.current.images, ...addedImages], [...attachmentsRef.current.files, ...addedFiles], replacementId);
		}
		catch (error) { setImageError(error instanceof Error ? error.message : String(error)); }
		finally { addingRef.current = false; setReading(false); }
	};
	useEffect(() => {
		const input = inputRef.current;
		if (!input) return;
		input.style.height = "auto";
		input.style.height = `${Math.min(200, Math.max(36, input.scrollHeight))}px`;
	}, [text]);

	const submit = async () => {
		const trimmed = text.trim();
		if ((!trimmed && !images.length && !files.length) || disabled || !!configurationHint || missingAttachments.length > 0 || sendingRef.current || reading) return;
		if (images.length && !canUseImages) { setImageError(imageCapabilityError); return; }
		sendingRef.current = true;
		const sentIds = new Set(images.map((image) => image.id));
		const sentFiles = new Set(files.map((file) => file.id));
		try { if (await onSend(appendTextFiles(trimmed, files), images, streaming && allowSteer ? "steer" : "follow_up")) { if (textRef.current === text) onTextChange(""); updateAttachments(attachmentsRef.current.images.filter((image) => !sentIds.has(image.id)), attachmentsRef.current.files.filter((file) => !sentFiles.has(file.id))); } } finally { sendingRef.current = false; }
	};

	const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.nativeEvent.isComposing || event.keyCode === 229 || document.querySelector("dialog[open]")) return;
		if (event.ctrlKey && event.shiftKey && event.key === "Backspace" && streaming) { event.preventDefault(); onAbort(); return; }
		if (event.key === "Escape") {
			event.preventDefault();
			if (menuOpen) setMenuDismissed(true);
			else if (!reading && !sendingRef.current) { if (editing) onCancelEdit(); else { onTextChange(""); updateAttachments([], []); } setImageError(undefined); }
			return;
		}
		if (menuOpen && (event.key === "ArrowDown" || event.key === "ArrowUp") && slash) { event.preventDefault(); setActiveOption((index) => Math.max(0, Math.min(options.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))); return; }
		if (menuOpen && !event.shiftKey && (event.key === "Enter" || event.key === "Tab")) {
			if (slash && options[activeOption]) { event.preventDefault(); onTextChange(`/${options[activeOption].name} `); return; }
			if (mention && mention[1].trim()) { event.preventDefault(); onTextChange(text.slice(0, text.lastIndexOf("@")) + `\`${mention[1].trim().replace(/`/g, "")}\` `); return; }
		}
		if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229) {
			event.preventDefault();
			void submit();
		}
	};

	return (
		<div className="composer-wrap"><div className="composer" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void addAttachments(Array.from(event.dataTransfer.files)); }}>
			<HarnessPicker />
			{configurationHint && permissions && !permissions.state.changing && <p className="composer-permission-notice" role="status">{configurationHint}</p>}
			{editing && <div className="editing-banner">编辑提问 · 发送后替换本轮及后续消息<button disabled={disabled || reading || sendingRef.current} onClick={onCancelEdit} aria-label="取消编辑"><Icon name="close" size={14} /></button></div>}
			{recoveryNotice && <span className="draft-restored" role="status" aria-live="polite">{recoveryNotice}</span>}
			{missingAttachments.map((item) => <div className="draft-notice" key={item.id}><span>{item.name} · 需要重新添加</span><Button variant="ghost" disabled={disabled || reading || sendingRef.current} aria-label={`重新添加 ${item.name}`} onClick={() => pickAttachments(item.id)}>重新添加</Button><Button variant="ghost" disabled={disabled || reading || sendingRef.current} aria-label={`移除缺失附件 ${item.name}`} onClick={() => onRemoveMissing?.(item.id)}>移除</Button></div>)}
			{menuOpen && <div className="composer-menu" aria-label={slash ? "命令面板" : "文件引用"}>
				{slash ? <>{options.map((command, index) => <button key={command.name} className={index === activeOption ? "focused" : ""} onClick={() => { onTextChange(`/${command.name} `); inputRef.current?.focus(); }} aria-label={`使用命令 ${command.name}`}><strong>/{command.name}</strong><span>{command.description}</span></button>)}{!options.length && <p>{commandError ? "无法读取命令列表，请重新连接后重试" : "暂无匹配命令"}</p>}</> : <p>输入项目相对路径，按 Enter 引用。<br />例如 @src/App.tsx · 外部文件可通过 + 添加文本或 Word 文件。</p>}
			</div>}
			{files.length > 0 && <div className="text-attachments">{files.map((file) => <div key={file.id}><Icon name={/\.docx$/i.test(file.name) ? "file" : "code"} size={14} /><span>{file.name}</span><button disabled={disabled || sendingRef.current} aria-label={`移除文件 ${file.name}`} onClick={() => updateAttachments(images, files.filter((item) => item.id !== file.id))}><Icon name="close" size={12} /></button></div>)}</div>}
			{images.length > 0 && <div className="attachment-list">{images.map((image) => <div className="attachment" key={image.id}><button className="image-trigger" aria-label={`放大图片：${image.name}`} onClick={() => setPreviewImage(image)}><img src={`data:${image.mimeType};base64,${image.data}`} alt={image.name} /></button><button className="attachment-remove" aria-label={`移除图片 ${image.name}`} disabled={disabled || sendingRef.current} onClick={() => updateAttachments(images.filter((item) => item.id !== image.id), files)}><Icon name="close" size={12} /></button><span title={image.name}>{image.name}</span></div>)}</div>}
			{previewImage && <ImageLightbox src={`data:${previewImage.mimeType};base64,${previewImage.data}`} alt={previewImage.name} onClose={() => setPreviewImage(undefined)} />}
			{(imageError || (images.length > 0 && !canUseImages)) && <p className="attachment-error" role="alert">{imageError ?? imageCapabilityError}</p>}
			<TextArea
				appearance="plain"
				ref={inputRef}
				className="composer-input"
				rows={1}
				value={text}
				placeholder={allowCommands ? "描述任务… / 命令 · @文件路径" : "描述任务… @文件路径"}
				aria-label="对话消息"
				onChange={(event) => onTextChange(event.target.value)}
				onKeyDown={onKeyDown}
				onPaste={(event) => { const selected = Array.from(event.clipboardData.files); if (selected.length) { event.preventDefault(); void addAttachments(selected); } }}
			/>
			<div className="composer-bottom"><span className="composer-context"><IconButton  onClick={() => pickAttachments()} disabled={disabled || reading || sendingRef.current} aria-label="添加图片、文本或 Word 文件" title="添加图片、UTF-8 文本或 Word（.docx）文件（支持拖放或粘贴）；Word 提取正文，单个最大 10 MiB"><Icon name="plus" size={20} /></IconButton>{allowModelSelection ? <ModelMenu models={models} model={model} onModel={onSelectModel} disabled={modelDisabled} thinkingLevel={thinkingLevel} thinkingLevels={thinkingLevels} thinkingDisabled={!connected} onThinkingLevel={onThinkingLevel} /> : <span title="模型由 Codex 配置控制">Codex · {model?.name ?? model?.id ?? "连接中"}</span>}<CodexPermissionPicker />{reading && <span>读取中…</span>}</span><input ref={fileRef} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,text/*,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,.log,.json,.ts,.tsx,.js,.rs,.py,.yaml,.yml,.toml" onChange={(event) => { const replacementId = replacementRef.current; replacementRef.current = undefined; void addAttachments(Array.from(event.target.files ?? []), replacementId); event.target.value = ""; }} /><div className="composer-actions">
				{streaming && allowSteer && hasContent && <IconButton onClick={onAbort} disabled={stopping || !connected} aria-label="停止生成" title="停止生成（Ctrl+Shift+Backspace）"><Icon name="stop" size={17} /></IconButton>}
				{streaming && (!hasContent || (!allowQueue && !allowSteer)) ? (
					<IconButton className="send-btn" variant="primary" size="primary" onClick={onAbort} disabled={stopping || !connected} aria-label="停止生成" title="停止生成（Ctrl+Shift+Backspace）">
						<Icon name="stop" size={17} />
					</IconButton>
				) : (
					<IconButton className="send-btn" variant="primary" size="primary" onClick={() => void submit()} disabled={disabled || !!configurationHint || missingAttachments.length > 0 || reading || !hasContent || (images.length > 0 && !canUseImages)} aria-label={streaming ? allowSteer ? "插话" : "发送并排队" : "发送消息"} title={missingAttachments.length > 0 ? "请重新添加或移除缺失附件后发送" : streaming ? allowSteer ? "插话到当前任务（Enter）" : "发送并排队（Enter）" : "发送消息（Enter）"}>
						<Icon name="arrow" size={19} />
					</IconButton>
				)}
			</div></div>
		</div></div>
	);
}
