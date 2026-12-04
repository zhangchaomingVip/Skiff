import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { Button, Popover } from "./ui";
import { useRef, useState } from "react";
import { Icon } from "./Icon";

/** Levels that cost noticeable extra thinking time; only they earn an accent cue. */
const ELEVATED_LEVELS = new Set(["high", "xhigh", "max"]);

/** One short Chinese name per pi key; the pill only rewords "off" as "no reasoning". */
const levelKeys = { off: "interactionMessages:off", minimal: "interactionContent:minimal", low: "interactionContent:low", medium: "interactionContent:medium", high: "interactionContent:high", xhigh: "interactionContent:extraHigh", max: "interactionContent:maximum" } as const;
export const reasoningLevelLabel = (level: string) => level in levelKeys ? uiI18n.t(levelKeys[level as keyof typeof levelKeys]) : level;

/** Thinking-level pill; hidden when the selected model cannot reason. */
export function ReasoningChip({ level, levels, disabled, onLevel }: {
	level?: string; levels: string[]; disabled: boolean; onLevel: (level: string) => void;
}) {
	useTranslation("interactionContent");
	const [open, setOpen] = useState(false);
	const root = useRef<HTMLDivElement>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	const canThink = levels.some((value) => value !== "off");
	const currentLevel = levels.includes(level ?? "") ? level : levels[0];
	if (!canThink) return null;
	// A reasoning level is a normal setting, not a switch that is flipped: the pill
	// stays as quiet as the model pill and only tints its star when raised.
	const thinking = Boolean(currentLevel && currentLevel !== "off");
	const elevated = Boolean(currentLevel && ELEVATED_LEVELS.has(currentLevel));
	const pillLabel = thinking && currentLevel ? reasoningLevelLabel(currentLevel) : uiI18n.t("interactionContent:noReasoning");

	return <div className="model-chip-wrap" ref={root}>
		<Button variant="setting" className={`reasoning-trigger${elevated ? " is-elevated" : ""}`} ref={trigger} disabled={disabled} onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-haspopup="dialog" aria-label={uiI18n.t("interactionContent:reasoningEffort")}>
			<Icon name="spark" size={14} />
			<span>{pillLabel}</span>
			<span className="chev-caret"><Icon name="chevron" size={12} /></span>
		</Button>
		{open && <Popover anchor={trigger} onClose={() => setOpen(false)} className="reasoning-popover" aria-label={uiI18n.t("interactionContent:reasoningEffort")}>
			<div className="reasoning-popover-title">{uiI18n.t("interactionContent:reasoningEffort")}</div>
			<div className="level-options" role="radiogroup" aria-label={uiI18n.t("interactionContent:reasoningEffort")}>{levels.map((value) => {
				const selected = currentLevel === value;
				return <button type="button" key={value} role="radio" aria-checked={selected} disabled={disabled} className="level-option" onClick={() => { onLevel(value); setOpen(false); trigger.current?.focus(); }}>
					<span className="level-option-label">{reasoningLevelLabel(value)}</span>
					{selected && <Icon name="check" size={14} />}
				</button>;
			})}</div>
		</Popover>}
	</div>;
}
