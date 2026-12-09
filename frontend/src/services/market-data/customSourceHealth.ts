export interface CustomSourceHealth {
  status: "connecting" | "connected" | "error" | "disconnected";
  checkedAt: number;
  error?: string;
}
let health: Readonly<Record<string, CustomSourceHealth>> = {};
const listeners = new Set<() => void>();
export const getCustomSourceHealth = () => health;
export const subscribeCustomSourceHealth = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function setCustomSourceHealth(id: string, status: CustomSourceHealth["status"], error?: string) {
  health = { ...health, [id]: { status, checkedAt: Date.now(), ...(error ? { error } : {}) } };
  listeners.forEach(listener => listener());
}
export function forgetCustomSourceHealth(id: string) {
  const next = { ...health }; delete next[id]; health = next;
  listeners.forEach(listener => listener());
}
