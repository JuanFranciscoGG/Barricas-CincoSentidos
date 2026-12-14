/**
 * «Compartir por WhatsApp» for a generated PNG (dedication, barrel today).
 *
 * Phones get the native share sheet with the image attached. Where the browser
 * can't share files (most desktops), nothing is saved to disk: the image is
 * copied to the clipboard and WhatsApp opens with the text, so the person only
 * pastes it in the chat. Downloading stays a separate, explicit button.
 */
export type ShareResult = "shared" | "cancelled" | "copied" | "text-only";

export async function shareImageToWhatsApp(blob: Blob, fileName: string, text: string): Promise<ShareResult> {
  let file: File | null = null;
  try {
    file = new File([blob], fileName, { type: "image/png" });
  } catch {}
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return "shared";
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return "cancelled";
    }
  }

  // Start the copy before opening the tab: both need the click's user activation.
  let copy: Promise<void> | null = null;
  try {
    if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
      copy = navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    }
  } catch {
    copy = null;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  if (!copy) return "text-only";
  try {
    await copy;
    return "copied";
  } catch {
    return "text-only";
  }
}

export function shareNote(result: ShareResult, what: string): string | null {
  switch (result) {
    case "shared":
      return "Se abrió el menú para compartir. Si elegiste WhatsApp, terminá el envío desde ahí.";
    case "copied":
      return `Abrimos WhatsApp y copiamos ${what}: elegí el chat y pegala (Ctrl+V o ⌘V) para adjuntarla.`;
    case "text-only":
      return `Abrimos WhatsApp con el mensaje. Para sumar ${what}, usá «Descargar imagen» y adjuntala en el chat.`;
    default:
      return null;
  }
}
