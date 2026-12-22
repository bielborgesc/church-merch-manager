import { Injectable } from '@nestjs/common';
import { BUSINESS_TIME_ZONE, dateIn, type IsoDate } from '../domain/calendar.js';

/** What day and moment it is, and waiting. A port, so that tests can choose the day. */
export abstract class Clock {
  /** Today in São Paulo: deadlines never depend on the server's time zone. */
  abstract today(): IsoDate;

  abstract now(): Date;

  /** Waits a while (a deliberate slowdown, such as for repeated wrong logins). */
  abstract pause(ms: number): Promise<void>;
}

@Injectable()
export class SystemClock extends Clock {
  today(): IsoDate {
    return dateIn(BUSINESS_TIME_ZONE, new Date());
  }

  now(): Date {
    return new Date();
  }

  pause(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
