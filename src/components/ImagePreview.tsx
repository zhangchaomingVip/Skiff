import { i18n as uiI18n } from "../i18n/core";
import { useTranslation } from "../i18n/react";
import { Dialog, IconButton } from "./ui";
import { useState } from "react";
import { Icon } from "./Icon";

/** Modal lightbox shared by sent message images and composer attachments. */
export function ImageLightbox({ src, alt = uiI18n.t("shellContent:image"), onClose }: { src: string; alt?: string; onClose: () => void }) {
	useTranslation("shellContent");
	return <Dialog className="image-lightbox" aria-label={uiI18n.t("shellContent:imagePreview")} onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
		<IconButton autoFocus aria-label={uiI18n.t("shellContent:closeImagePreview")} onClick={onClose}><Icon name="close" /></IconButton><img src={src} alt={uiI18n.t("shellMessages:enlargedImage", { name: alt })} />
	</Dialog>;
}

export function ImagePreview({ src, alt = uiI18n.t("shellContent:messageAttachment") }: { src: string; alt?: string }) {
	useTranslation("shellContent");
	const [open, setOpen] = useState(false);
	return <>
		<button className="image-trigger" aria-label={uiI18n.t("shellMessages:enlargeImage", { name: alt })} onClick={() => setOpen(true)}><img className="message-image" src={src} alt={alt} loading="lazy" /></button>
		{open && <ImageLightbox src={src} alt={alt} onClose={() => setOpen(false)} />}
	</>;
}
