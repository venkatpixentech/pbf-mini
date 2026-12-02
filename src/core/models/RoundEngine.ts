// Round phase sequencer with no timers: server time or the game decides when to advance(). Never decides outcomes
// (see docs/01).

export type PhaseDef<P extends string> = { next: P };

export type PhaseChange<P extends string> = { from: P | null; to: P };

export class RoundEngine<P extends string> {
  private current: P | null = null;
  private listeners = new Set<(change: PhaseChange<P>) => void>();
  private readonly phases: Record<P, PhaseDef<P>>;
  private readonly initial: P;

  constructor(phases: Record<P, PhaseDef<P>>, initial: P) {
    this.phases = phases;
    this.initial = initial;
  }

  get phase(): P | null {
    return this.current;
  }

  on(listener: (change: PhaseChange<P>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    this.enter(this.initial);
  }

  /** Ignored when stopped. */
  advance(): void {
    if (this.current !== null) this.enter(this.phases[this.current].next);
  }

  stop(): void {
    this.current = null;
  }

  private enter(to: P): void {
    const from = this.current;
    this.current = to;
    this.listeners.forEach((listener) => listener({ from, to }));
  }
}
