type FsElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
  webkitRequestFullScreen?: () => Promise<void> | void;
};

type FsDocument = Document & {
  webkitExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenElement?: Element | null;
};

export async function enterImmersive() {
  const el = document.documentElement as FsElement;
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen({ navigationUI: "hide" });
      return;
    }
    await el.webkitRequestFullscreen?.();
    el.webkitRequestFullScreen?.();
  } catch {
    /* iPhone browsers keep their own chrome; the page still fills the viewport. */
  }
}

export async function exitInvite() {
  const doc = document as FsDocument;
  try {
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else await doc.webkitExitFullscreen?.();
    }
  } catch {
    /* ignore */
  }

  window.close();
  if (window.closed) return;
  if (window.history.length > 1) window.history.back();
}
