export const javaSource = `package demo;

import java.util.List;

/** 只读示例：AI 修改文件，人来阅读与 review。 */
public class Greeter {
	private final String prefix;

	public Greeter(String prefix) {
		this.prefix = prefix;
	}

	public String greet(String name) {
		if (name == null || name.isBlank()) {
			return "你好，访客";
		}
		return prefix + ", " + name;
	}

	public List<String> greetAll(List<String> names) {
		return names.stream()
			.map(this::greet)
			.toList();
	}

	public static void main(String[] args) {
		var greeter = new Greeter("Hello");
		System.out.println(greeter.greet("Skiff"));
	}
}
`;

export const pythonSource = `from dataclasses import dataclass
from typing import Iterable


@dataclass(frozen=True)
class Greeter:
    """构建一条问候语，不修改外部状态。"""

    prefix: str = "你好"

    def greet(self, name: str) -> str:
        if not name.strip():
            return f"{self.prefix}，访客"
        return f"{self.prefix}，{name}"

    def greet_all(self, names: Iterable[str]) -> list[str]:
        return [self.greet(name) for name in names]


def main() -> None:
    greeter = Greeter()
    for message in greeter.greet_all(["Skiff", "读者"]):
        print(message)


if __name__ == "__main__":
    main()
`;

export const codeFiles = {
	"Greeter.java": javaSource,
	"greeter.py": pythonSource,
	"notes.unknown": "public class Unknown {\n    // Manual language selection\n    String message = \"hello\";\n}\n",
	"long.py": pythonSource + "\n# A long line that should wrap without creating extra line numbers\nmessage = \"" + "中文长行与 English text ".repeat(40) + "\"\n\n" + Array.from({ length: 3000 }, (_, i) => `value_${i} = ${i}  # 持续阅读 ${i}`).join("\n"),
	"crlf.py": "# CRLF 与制表符\r\ndef greet(name):\r\n\treturn 'Hello, ' + name\r\n",
	"empty.py": "",
	"README.md": "# 阅读与 review\n\nAI 修改，人来查看。\n\n[Java 示例](Greeter.java)\n\n~~~java\npublic class Greeter {}\n~~~\n",
	"view.tsx": "export function Greeting({ name }: { name: string }) {\n\treturn <h1>Hello, {name}</h1>;\n}\n",
	"near-limit.py": "# 接近预览上限，验证虚拟滚动\n" + Array.from({ length: 40000 }, (_, i) => `item_${i} = ${i}  # large document`).join("\n"),
};

export function installCodeFixture(win) {
	const original = win.__TAURI_INTERNALS__.invoke;
	win.codeFixture = { files: { ...codeFiles }, reads: [], writes: [], failure: false, revision: 0 };
	win.__TAURI_INTERNALS__.invoke = async (command, args) => {
		if (/write|save.*file|delete.*file/.test(command)) win.codeFixture.writes.push(command);
		if (command === "list_project_directory") return { path: "", entries: Object.keys(codeFiles).map((path) => ({ name: path, path, kind: "file" })), truncated: false };
		if (command === "read_project_file") {
			win.codeFixture.reads.push(args.path);
			if (win.codeFixture.failure) { win.codeFixture.failure = false; throw new Error("文件暂时不可访问"); }
			if (!(args.path in win.codeFixture.files)) throw new Error("文件不存在");
			return { path: args.path, kind: "text", content: win.codeFixture.files[args.path], size: win.codeFixture.files[args.path].length, version: `code-${win.codeFixture.revision}` };
		}
		return original(command, args);
	};
}

export async function inspectCodeReader() {
	const [{ EditorView }, { foldedRanges }] = await Promise.all([import("@codemirror/view"), import("@codemirror/language")]);
	const view = EditorView.findFromDOM(document.querySelector(".cm-editor"));
	const scroll = view.scrollSnapshot().value;
	return { text: view.state.doc.toString(), lines: view.state.doc.lines, readOnly: view.state.readOnly, head: view.state.selection.main.head, anchor: view.state.selection.main.anchor, folds: foldedRanges(view.state).size, line: view.state.doc.lineAt(view.state.selection.main.head).number, topLine: view.state.doc.lineAt(scroll.range.head).number, topOffset: scroll.yMargin };
}
