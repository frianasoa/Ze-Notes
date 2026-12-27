/**
 * Calls `act` once a page is gone, closed or loaded again: React is not told of it. A frame inside the page tells it to
 * the page as well when it goes itself, and that one is not the page. Gives what stops waiting.
 */
export function onpagegone(page: Window, act: () => void): () => void {
  const heard = ({ target }: Event) => {
    if (target === page.document) act();
  };
  page.addEventListener("pagehide", heard);
  return () => page.removeEventListener("pagehide", heard);
}
