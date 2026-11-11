type Listener = () => void;

const globalForEvents = globalThis as unknown as {
  __orderEventListeners?: Set<Listener>;
};

const listeners = (globalForEvents.__orderEventListeners ??= new Set<Listener>());

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function publish(): void {
  for (const listener of listeners) {
    listener();
  }
}
