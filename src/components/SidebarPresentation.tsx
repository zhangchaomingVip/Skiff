import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { useEffect, useState, type ReactNode } from "react";
import { Dialog } from "./ui";

export function SidebarPresentation({ children, activityBar, onClose, label = uiI18n.t("shellContent:projectsAndChats"), active = true }: { children: ReactNode; activityBar?: ReactNode; onClose: () => void; label?: string; active?: boolean }) {
	useTranslation("shellContent");
	const [narrow, setNarrow] = useState(() => window.innerWidth <= 760);
	useEffect(() => {
		const query = window.matchMedia("(max-width: 760px)");
		const change = () => setNarrow(query.matches);
		query.addEventListener("change", change);
		return () => query.removeEventListener("change", change);
	}, []);
	return narrow ? active ? <Dialog variant="drawer" onClose={onClose} returnFocusSelector=".activity-bar button[aria-current='page']" aria-label={label}><div className="drawer-workbench">{activityBar}{children}</div></Dialog> : null : <>{children}</>;
}
