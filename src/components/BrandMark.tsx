/** Shared PITREE brand mark for the title bar and About page. */
export function BrandMark({ size = 26, done = false }: { size?: number; done?: boolean }) {
	const source = done ? "/pitree-done.svg" : "/pitree-icon.svg";
	return <img className="brand-mark" width={size} height={size} src={source} alt="" aria-hidden="true" />;
}
