import { useEffect, useState } from "react";
import { formatElapsedSeconds } from "./usage";
import { i18n } from "../i18n/core";

/** Only the live turn ticks, using the session's actual run start rather than mount time. */
export function useTurnElapsed(active: boolean, startedAt?: number): string {
	const [now, setNow] = useState(Date.now);
	const validStart = startedAt !== undefined && Number.isFinite(startedAt);
	useEffect(() => {
		if (!active || !validStart) return;
		setNow(Date.now());
		const timer = window.setInterval(() => setNow(Date.now()), 1000);
		return () => window.clearInterval(timer);
	}, [active, startedAt, validStart]);
	return validStart ? i18n.t("conversation:duration", { time: formatElapsedSeconds(Math.max(0, Math.max(now, Date.now()) - startedAt) / 1000) }) : i18n.t("conversation:measuringDuration");
}
