import { useLayoutEffect, useRef } from "react";

export type PreviewScroll = { top: number; left: number };

/** Preserve position through asynchronous reads and image layout, until the reader interacts. */
export function usePreviewScroll(position: PreviewScroll) {
	const ref = useRef<HTMLDivElement>(null);
	const stopRestore = useRef<() => void>(() => {});
	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;
		const top = position.top;
		const left = position.left;
		let restoring = true;
		const restore = () => {
			if (!restoring || !element.clientHeight) return;
			element.scrollTop = top;
			element.scrollLeft = left;
		};
		const observer = new ResizeObserver(restore);
		const stop = () => { restoring = false; observer.disconnect(); };
		stopRestore.current = stop;
		const save = () => {
			if (!element.clientHeight || restoring) return;
			position.top = element.scrollTop;
			position.left = element.scrollLeft;
		};
		observer.observe(element);
		if (element.firstElementChild) observer.observe(element.firstElementChild);
		restore();
		element.addEventListener("scroll", save);
		for (const name of ["wheel", "pointerdown", "keydown", "touchstart"]) element.addEventListener(name, stop, { passive: true });
		return () => {
			if (!restoring) save();
			observer.disconnect();
			element.removeEventListener("scroll", save);
			for (const name of ["wheel", "pointerdown", "keydown", "touchstart"]) element.removeEventListener(name, stop);
		};
	}, [position]);
	return { ref, stopRestore };
}
