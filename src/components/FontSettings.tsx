import { DEFAULT_TYPOGRAPHY, FONT_FAMILIES, setTypographyPreference, useTypographyPreference, type TypographyPreference } from "../typography";
import { Select } from "./ui";
import { useTranslation } from "../i18n/react";

/** Typography card on the appearance page. Changes apply and save immediately. */
export function FontSettings() {
	const { t } = useTranslation("settings");
	const preference = useTypographyPreference();
	return <div className="settings-group">
		<div className="settings-row">
			<div className="settings-row-text"><label className="settings-row-title" htmlFor="settings-font-family">{t("appearance.font")}</label></div>
			<Select id="settings-font-family" value={preference.family} onChange={(event) => setTypographyPreference({ ...preference, family: event.target.value as TypographyPreference["family"] })}>{FONT_FAMILIES.map(({ value }) => <option key={value} value={value}>{t(`appearance.fonts.${value}`)}</option>)}</Select>
		</div>
		<div className="settings-row">
			<div className="settings-row-text"><label className="settings-row-title" htmlFor="settings-font-size">{t("appearance.fontSize")}</label></div>
			<Select id="settings-font-size" value={preference.size} onChange={(event) => setTypographyPreference({ ...preference, size: Number(event.target.value) })}>{Array.from({ length: 9 }, (_, index) => index + 12).map((size) => <option key={size} value={size}>{size === DEFAULT_TYPOGRAPHY.size ? t("appearance.defaultSize", { size }) : `${size} px`}</option>)}</Select>
		</div>
	</div>;
}
