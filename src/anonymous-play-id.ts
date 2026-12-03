const KEY = 'hey-rhythm-anonymous-play-v1';
const isId = (value: string | null): value is string => value !== null && /^[a-f0-9]{32}$/.test(value);

export function anonymousPlayId(): string | null {
  try {
    const previous = localStorage.getItem(KEY);
    if (isId(previous)) return previous;
    const random = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(random, byte => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(KEY, id);
    const stored = localStorage.getItem(KEY);
    return isId(stored) ? stored : null;
  } catch {
    return null;
  }
}
