import { setThemePreference, useThemePreference } from "../theme";
import { Icon } from "./Icon";
import { IconButton, Tooltip } from "./ui";
import { useTranslation } from "../i18n/react";

export function ThemeToggle() {
	const { t } = useTranslation("settings");
	const theme = useThemePreference();
	const label = t(`appearance.${theme}`);
	return <Tooltip text={t("appearance.themeHint", { theme: label })}><IconButton onClick={() => setThemePreference(theme === "system" ? "light" : theme === "light" ? "dark" : "system")} aria-label={t("appearance.themeAction", { theme: label })}><Icon name={theme === "system" ? "monitor" : theme === "dark" ? "moon" : "sun"} size={16} /></IconButton></Tooltip>;
}
