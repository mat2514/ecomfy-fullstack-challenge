/** Reloj inyectable: permite fake timers deterministas en pruebas (docs/research/06). */
export interface Clock {
  now(): number; // epoch ms
}
export const systemClock: Clock = { now: () => Date.now() };

export class ManualClock implements Clock {
  constructor(private t = Date.UTC(2026, 0, 1, 12, 0, 0)) {}
  now() { return this.t; }
  advance(ms: number) { this.t += ms; }
  set(t: number) { this.t = t; }
}
