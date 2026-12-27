/** Shows over the table that something is on its way. Gives what takes this away, to be called once. */
export function showwaiting(context: zty.MenuContext | undefined, message: string): () => void {
  context?.setLoadingMessage?.(message);
  context?.setIsLoading?.(true);
  return () => {
    // The page it was asked from may be gone when the answer comes.
    try {
      context?.setIsLoading?.(false);
    } catch (e) {
      Zotero.logError(e as Error);
    }
  };
}
