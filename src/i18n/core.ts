import { createInstance } from "i18next";
import { resources } from "./resources";
import type { Language } from "./language";

/** Pure translation runtime shared by display formatters and the React adapter. */
export const i18n = createInstance();
void i18n.init({ resources, lng: "zh-CN", fallbackLng: "zh-CN", supportedLngs: ["zh-CN", "en"], load: "currentOnly", defaultNS: "common", initAsync: false, interpolation: { escapeValue: false } });
export const currentLanguage = (): Language => i18n.resolvedLanguage === "en" ? "en" : "zh-CN";
