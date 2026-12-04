import { useTranslation } from "../i18n/react";
import { setLanguagePreference, useLanguagePreference } from "../i18n/runtime";
import { isLanguagePreference } from "../i18n/language";
import { Select } from "./ui";

/** Development preview until the remaining application surfaces are translated. */
export function LanguageSettings() {
	const { t } = useTranslation("settings");
	const preference = useLanguagePreference();
	return <div className="settings-group"><div className="settings-row">
		<div className="settings-row-text"><label className="settings-row-title" htmlFor="settings-language">{t("appearance.language")}</label></div>
		<Select id="settings-language" value={preference} onChange={(event) => { if (isLanguagePreference(event.target.value)) setLanguagePreference(event.target.value); }}>
			<option value="system">{t("appearance.systemLanguage")}</option>
			<option value="zh-CN" lang="zh-CN">简体中文</option>
			<option value="en" lang="en">English</option>
		</Select>
	</div></div>;
}
