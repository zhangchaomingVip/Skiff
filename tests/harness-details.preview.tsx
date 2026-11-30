import { useRef, useState } from "react";
import ReactDOM from "react-dom/client";
import { HarnessPickerMenu } from "../src/components/HarnessPicker";
import { HarnessMark } from "../src/components/HarnessIcon";
import { ModelMenu } from "../src/components/ModelMenu";
import { Button, Popover } from "../src/components/ui";
import "../src/tokens.css";
import "../src/index.css";
import "../src/components/ui.css";

const params = new URLSearchParams(location.search);
document.documentElement.dataset.theme = params.get("theme") === "dark" ? "dark" : "light";
const count = Math.min(20, Math.max(1, Number(params.get("count")) || 8));
// Synthetic choices exercise only presentation; no additional CLI is registered or started.
const options = Array.from({ length: count }, (_, index) => ({ value: `sample-${index}`, name: `示例 ${index + 1}`, description: "用于验证长列表与键盘导航的模拟选项", icon: <HarnessMark engine={index % 2 ? "codex" : "pi"} size={24} /> }));
const model = { provider: "siliconflow", id: "siliconflow/deepseek-ai/DeepSeek-V4.1-Flash", reasoning: true };
function Preview() {
	const trigger = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	const [selected, setSelected] = useState(options[count - 1].value);
	return <main style={{ padding: "24px", height: "100vh", display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: "16px" }}>
		<output aria-label="当前示例">{selected}</output>
		<div className="composer" style={{ width: "100%" }}>
			<Button ref={trigger} onClick={() => setOpen(value => !value)} aria-label="打开示例 Harness">打开模拟选项</Button>
			{open && <Popover anchor={trigger} onClose={() => setOpen(false)} className="harness-selector" aria-label="示例 Harness"><HarnessPickerMenu options={options} selected={selected} disabled={false} onSelect={setSelected} onBrowse={() => setOpen(false)} /></Popover>}
			<div className="composer-bottom"><div className="composer-context"><ModelMenu models={[model]} model={model} disabled={false} onModel={() => {}} thinkingLevel="low" thinkingLevels={["low", "high"]} /></div></div>
		</div>
	</main>;
}
ReactDOM.createRoot(document.getElementById("root")!).render(<Preview />);
