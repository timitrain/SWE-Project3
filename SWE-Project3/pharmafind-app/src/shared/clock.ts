/** Time source (plan T013). The demo clock can be advanced so 15-minute, 24-hour etc. rules can be shown. */
export interface Clock {
  now(): Date;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class DemoClock implements Clock {
  private offsetMs = 0;
  private fixed: number | null;

  constructor(fixedAt?: Date) {
    this.fixed = fixedAt ? fixedAt.getTime() : null;
  }

  now(): Date {
    const base = this.fixed ?? Date.now();
    return new Date(base + this.offsetMs);
  }

  advanceMinutes(minutes: number): void {
    this.offsetMs += minutes * 60_000;
  }

  /** Test helper: pin the clock to an instant. */
  setTo(at: Date): void {
    this.fixed = at.getTime();
    this.offsetMs = 0;
  }

  reset(): void {
    this.offsetMs = 0;
  }
}

export function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * 60_000);
}

export function addHours(d: Date, hours: number): Date {
  return addMinutes(d, hours * 60);
}
