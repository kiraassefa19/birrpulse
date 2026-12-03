import { findDate } from '@/infrastructure/parsers/shared';

const arrived = (m: number, d: number, h = 8, min = 40) => new Date(2026, m - 1, d, h, min);

describe('reading a date a bank printed', () => {
  it('reads day-first, as most Ethiopian banks print it, when nothing says otherwise', () => {
    expect(findDate('sent at 10/11/26 08:39:32', arrived(11, 10))).toEqual(new Date(2026, 10, 10, 8, 39, 32));
    expect(findDate('on 05/03/2026 14:05', arrived(3, 5, 14, 6))).toEqual(new Date(2026, 2, 5, 14, 5));
  });

  it('reads it month-first when that is the one that matches when the message arrived', () => {
    // The same text, "10/11/26", from a bank that prints month first: the message arrived on 11 October.
    expect(findDate('sent at 10/11/26 08:39:32', arrived(10, 11))).toEqual(new Date(2026, 9, 11, 8, 39, 32));
    expect(findDate('on 03/05/2026 14:05', arrived(3, 5, 14, 6))).toEqual(new Date(2026, 2, 5, 14, 5)); // printed month first: 5 March, since 3 May is two months from when it arrived
    expect(findDate('on 11-10-2026 09:00', arrived(11, 10, 9, 1))).toEqual(new Date(2026, 10, 10, 9, 0)); // 10 Nov, not 11 Oct
  });

  it('keeps the first reading when neither is near the arrival, such as a message delivered late', () => {
    expect(findDate('on 10/11/26 08:39', arrived(12, 30))).toEqual(new Date(2026, 10, 10, 8, 39));
  });

  it('is not confused by dates that can only be read one way, or by other formats', () => {
    expect(findDate('on 25/10/2026 08:39', arrived(12, 30))).toEqual(new Date(2026, 9, 25, 8, 39));
    expect(findDate('on 2026-11-10 08:39', arrived(10, 11))).toEqual(new Date(2026, 10, 10, 8, 39)); // ISO is never swapped
    expect(findDate('on 10-Nov-2026 08:39', arrived(10, 11))).toEqual(new Date(2026, 10, 10, 8, 39));
    expect(findDate('on 07/07/2026 08:39', arrived(7, 7))).toEqual(new Date(2026, 6, 7, 8, 39)); // day and month alike
    expect(findDate('no date here', arrived(11, 10))).toEqual(arrived(11, 10));
  });
});
