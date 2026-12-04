/** Ratio and resolution sit behind one chip in the composer. */
export function imageSizeMenu(page) {
	const trigger = page.getByRole("button", { name: /^画面参数/ });
	const menu = page.getByRole("dialog", { name: "选择画面尺寸", exact: true });
	return {
		trigger,
		menu,
		ratios: menu.getByRole("group", { name: "画面比例", exact: true }),
		resolutions: menu.getByRole("group", { name: "分辨率", exact: true }),
		output: page.locator(".generation-size-output"),
		async open() { if (!await menu.count()) { await trigger.click(); await menu.waitFor(); } },
		async close() { if (await menu.count()) await page.keyboard.press("Escape"); },
	};
}

/** Every route shares one composer, so a gallery test only has to pick the
 *  canvas that scopes the feed. */
export async function openDesignCanvas(page, name) {
	await page.locator(".studio-home").waitFor();
	if (name === undefined && await page.locator(".design-canvas-scene").isVisible()) return;
	const nav = page.locator(".design-sidebar").getByRole("navigation", { name: "对话", exact: true });
	if (!await nav.isVisible()) await page.getByRole("button", { name: "切换侧栏", exact: true }).click();
	const activeName = name === undefined ? await page.evaluate(() => {
		const state = JSON.parse(localStorage.getItem("skiff.design.canvases.v1") ?? "null");
		return state?.canvases?.find(canvas => canvas.id === state.activeId)?.name;
	}) : undefined;
	const targetName = name === undefined ? activeName ?? "早期作品" : name === "未分组" ? "早期作品" : name;
	const target = nav.getByRole("button", { name: targetName, exact: true });
	// Empty studios create a conversation only after the first prompt is sent.
	if (targetName === "早期作品" && !await target.count()) {
		await page.locator(".design-sidebar").getByRole("button", { name: "新对话", exact: true }).click();
		return;
	}
	await target.click();
	await page.locator(".design-canvas-scene").waitFor();
}

/** Return the shared composer dock used by the home and conversation routes. */
export async function openCanvasComposer(page) {
	const composer = page.locator(".design-composer[data-variant=hero]");
	await composer.waitFor();
	return composer;
}

/** Drive the public mode switch before choosing a mode-specific activity. */
export function workbenchTool(page, name) {
	const locator = page.getByRole("navigation", { name: "工作区工具", exact: true }).getByRole("button", { name, exact: true });
	const click = locator.click.bind(locator);
	locator.click = async (options) => {
		const design = name === "生图" || name === "生成视频";
		const switcher = page.getByRole("button", { name: design ? "设计工作区" : "代码工作区", exact: true });
		const switched = await switcher.getAttribute("aria-pressed") !== "true";
		if (switched) {
			if (await page.locator("dialog[open][data-variant=drawer]").count()) await page.keyboard.press("Escape");
			await switcher.click();
		}
		if (!switched || await locator.getAttribute("aria-pressed") !== "true") await click(options);
		if (design && await page.getByRole("dialog", { name: "Design 导航", exact: true }).count()) await page.keyboard.press("Escape");
	};
	return locator;
}
