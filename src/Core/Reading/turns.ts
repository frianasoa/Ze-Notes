/**
 * Work on one thing, one at a time — AI zone. Pure.
 *
 * Reading a list, changing it and writing it back takes several steps, and two callers at the same
 * moment would each write a list without the other's change. Here the second waits for the first.
 */

export type InTurn = <T>(key: string, work: () => Promise<T>) => Promise<T>;

/** A set of queues, one per key. Work must not ask for a turn on its own key: it would wait for itself. */
export function turns(): InTurn {
  const last = new Map<string, Promise<unknown>>();
  return <T>(key: string, work: () => Promise<T>): Promise<T> => {
    const mine = (last.get(key) ?? Promise.resolve()).then(work);
    // Failed work is its own caller's to hear about; the next in line goes on.
    const settled = mine.then(
      () => undefined,
      () => undefined,
    );
    last.set(key, settled);
    void settled.then(() => {
      if (last.get(key) === settled) last.delete(key);
    });
    return mine;
  };
}
