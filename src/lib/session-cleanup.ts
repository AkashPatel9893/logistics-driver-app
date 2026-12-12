/**
 * Lightweight cleanup registry so feature caches (job collect cache, location store, etc.)
 * can reset cleanly when the partner signs out without circular imports into `use-auth-store`.
 */
const cleanupHandlers = new Set<() => void>();

export function registerSessionCleanup(handler: () => void): () => void {
  cleanupHandlers.add(handler);
  return () => cleanupHandlers.delete(handler);
}

export function runSessionCleanup(): void {
  for (const handler of cleanupHandlers) {
    try {
      handler();
    } catch {
      // Never block sign-out on a cleanup listener.
    }
  }
}
