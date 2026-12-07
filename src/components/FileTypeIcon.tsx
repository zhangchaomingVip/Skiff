import type { ReactNode } from "react";
import { fileTypeForPath, type FileType } from "../workbench/fileTypes";

function Badge({ background, foreground, label, small = false }: { background: string; foreground: string; label: string; small?: boolean }) {
	return <><rect x="1.5" y="2" width="17" height="16" rx="3" fill={background} /><text x="10" y="13.2" fill={foreground} fontFamily="Arial, sans-serif" fontSize={small ? "6.2" : "7.5"} fontWeight="700" textAnchor="middle">{label}</text></>;
}

function Glyph({ type }: { type: FileType }): ReactNode {
	switch (type) {
		case "markdown": return <path d="M3 15V4l7 7 7-7v11" fill="none" stroke="#3977c5" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />;
		case "python": return <>
			<path fill="#3977a9" d="M9.8 2.2c-1.1 0-2.1.2-2.9.6C5.3 3.6 5 4.5 5 6v1.8h4.2v.8H3.8c-1.1 0-2 .6-2.3 1.8-.4 1.4-.4 2.3 0 3.7.3 1.1.9 1.8 2 1.8h1.3v-2.4c0-1.3 1.1-2.4 2.4-2.4h3.9c1.1 0 2-.9 2-2V5.9c0-1.4-.3-2.3-1.9-3.1-.4-.2-.9-.6-1.4-.6Z" />
			<path fill="#f2c64b" d="M10.2 17.8c1.1 0 2.1-.2 2.9-.6 1.6-.8 1.9-1.7 1.9-3.2v-1.8h-4.2v-.8h5.4c1.1 0 2-.6 2.3-1.8.4-1.4.4-2.3 0-3.7-.3-1.1-.9-1.8-2-1.8h-1.3v2.4c0 1.3-1.1 2.4-2.4 2.4H8.9c-1.1 0-2 .9-2 2v3.2c0 1.4.3 2.3 1.9 3.1.4.2.9.6 1.4.6Z" />
			<circle cx="7.5" cy="5" r=".75" fill="#fff" /><circle cx="12.5" cy="15" r=".75" fill="#fff" />
		</>;
		case "javascript": return <Badge background="#e8bc32" foreground="#302a17" label="JS" />;
		case "typescript": return <Badge background="#3977c5" foreground="#fff" label="TS" />;
		case "json": return <g fill="none" stroke="#9a62b3" strokeWidth="1.7" strokeLinecap="round"><path d="M7 3C4.5 3 5.7 6.5 4.3 8.2c-.4.5-1 .7-1.8.8.8.1 1.4.3 1.8.8C5.7 11.5 4.5 15 7 15M13 3c2.5 0 1.3 3.5 2.7 5.2.4.5 1 .7 1.8.8-.8.1-1.4.3-1.8.8-1.4 1.7-.2 5.2-2.7 5.2" /></g>;
		case "yaml": return <><path d="M5 2.5h6l4 4v11h-10Z" fill="none" stroke="#c8516a" strokeWidth="1.5" strokeLinejoin="round" /><path d="M11 2.5v4h4" fill="none" stroke="#c8516a" strokeWidth="1.5" /><text x="10" y="13.5" fill="#c8516a" fontFamily="Arial, sans-serif" fontSize="7" fontWeight="700" textAnchor="middle">Y</text></>;
		case "html": return <g fill="none" stroke="#4d9464" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m6.5 5-4 5 4 5m7-10 4 5-4 5M11.5 3l-3 14" /></g>;
		case "css": return <Badge background="#3977c5" foreground="#fff" label="#" />;
		case "docker": return <g fill="#3578b9"><path d="M2 10h2v2H2Zm3-2h2v2H5Zm0 3h2v2H5Zm3-4h2v2H8Zm0 3h2v2H8Zm0 3h2v2H8Zm3-2h2v2h-2Zm0-3h2v2h-2Zm3 3h2v2h-2Z" /><path d="M1.5 13.2c2.5.2 4.8.3 7.1-.1 1.5-.3 2.5-1 3.2-2.1.6.2 1.7.3 2.6-.3.5-.3.9-.8 1.2-1.4.8.5 1.4 1.3 1.6 2.2-.5.2-.9.5-1.2.8.4 1.1-.1 2.1-1.2 3.1-1.4 1.4-3.7 2.2-6.7 2.2-3.8 0-6.1-1.5-6.6-4.4Z" /></g>;
		case "config": return <g fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeLinecap="round"><path d="M3 5h14M3 9h14M3 13h14M3 17h9" /><path d="m6 3-2 4m7-2-2 4m7 2-2 4" /></g>;
		case "shell": return <><rect x="2" y="3" width="16" height="14" rx="2" fill="none" stroke="var(--muted)" strokeWidth="1.5" /><path d="m5 7 3 3-3 3m5 0h5" fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></>;
		case "java": return <g fill="none" stroke="#c87543" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7.5 2c-1.2 1.2 1.2 2 0 3.2M11 2c-1.2 1.2 1.2 2 0 3.2" /><path d="M4 8h10v4.2c0 2.3-1.8 3.8-5 3.8s-5-1.5-5-3.8Z" fill="#c87543" /><path d="M14 9h1a2.2 2.2 0 0 1 0 4.4h-1.5M3 18h13" /></g>;
		case "rust": return <Badge background="#9a6647" foreground="#fff" label="RS" small />;
		case "go": return <Badge background="#3196b5" foreground="#fff" label="GO" small />;
		case "cpp": return <Badge background="#3977c5" foreground="#fff" label="C++" small />;
		case "sql": return <g fill="none" stroke="#8463ad" strokeWidth="1.5"><ellipse cx="10" cy="5" rx="6" ry="2.5" /><path d="M4 5v5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V5M4 10v5c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5v-5" /></g>;
		case "image": return <g fill="none" stroke="#4d9464" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="2.5" y="3" width="15" height="14" rx="2" /><circle cx="7" cy="7.5" r="1.3" /><path d="m3.5 14 4-4 3 3 2-2 4 4" /></g>;
		case "text": return <g fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 2.5h6l4 4v11H5Z" /><path d="M11 2.5v4h4M7.5 10h5m-5 3h5" /></g>;
		default: return <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 2.5h6l4 4v11H5Z" /><path d="M11 2.5v4h4" /></g>;
	}
}

/** Small local, dependency-free glyphs; brand colours stay fixed in both themes. */
export function FileTypeIcon({ path, size = 16 }: { path: string; size?: number }) {
	const type = fileTypeForPath(path);
	return <svg className="file-type-icon" data-file-type={type} width={size} height={size} viewBox="0 0 20 20" aria-hidden="true"><Glyph type={type} /></svg>;
}
