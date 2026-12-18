/** Export only after the mounted 2D artwork has finished loading (or shown a fallback). */
export function waitForArtwork(root: HTMLElement): Promise<void> {
  if (!root.querySelector('[data-ready="false"]')) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = () => {
      if (root.querySelector('[data-ready="false"]')) return;
      observer.disconnect(); clearTimeout(timeout); resolve();
    };
    const observer = new MutationObserver(finish);
    const timeout = setTimeout(() => { observer.disconnect(); reject(new Error('Artwork is still loading. Please try exporting again.')); }, 15000);
    observer.observe(root, { subtree: true, attributes: true, attributeFilter: ['data-ready'], childList: true });
    finish();
  });
}
