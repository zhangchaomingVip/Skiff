import { Button } from "./ui";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { useTranslation } from "../i18n/react";

export function CopyButton({ text, label, iconOnly = false }: { text: string; label: string; iconOnly?: boolean }) {
	const { t } = useTranslation("common");
	const [status, setStatus] = useState<"idle" | "copied" | "copyFailed">("idle");
	const timer = useRef<number>();
	useEffect(() => () => window.clearTimeout(timer.current), []);
	return <Button size="compact" variant="ghost" className="copy-btn" aria-label={label} title={iconOnly ? undefined : label} onClick={async () => {
		try { await navigator.clipboard.writeText(text); setStatus("copied"); }
		catch { setStatus("copyFailed"); }
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setStatus("idle"), 2000);
	}}><Icon name={status === "copied" ? "check" : "copy"} size={14} /><span className={iconOnly ? "sr-only" : undefined} role="status">{t(status === "idle" ? "copy" : status)}</span></Button>;
}
