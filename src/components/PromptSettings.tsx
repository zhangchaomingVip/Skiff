import { SystemPromptViewer } from "./SystemPromptViewer";

export function PromptSettings({ sessionPath }: { sessionPath?: string }) {
	return <div className="prompt-settings">
		<SystemPromptViewer key={sessionPath} sessionPath={sessionPath} />
	</div>;
}
