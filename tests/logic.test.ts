// The rules people would notice if they broke: weeks, streaks, quarters, and test schedules.
import { describe, it, expect } from 'vitest';
import { getWeekStart, weeksBetween, isStreakAlive, isStreakAtRisk } from '../src/db';
import { quarterKey, goalQuarter, formatQuarter, parseMonthSchedule, serializeMonthSchedule } from '../src/types';
import type { Goal } from '../src/types';

const monday = (y: number, m: number, d: number) => getWeekStart(new Date(y, m - 1, d));

describe('weeks', () => {
  it('start on Monday at midnight', () => {
    const start = new Date(getWeekStart(new Date(2026, 11, 9, 15, 30))); // Wed Dec 9, 2026
    expect([start.getDay(), start.getDate(), start.getHours()]).toEqual([1, 7, 0]);
  });
  it('put Sunday in the week that began the Monday before', () => {
    expect(getWeekStart(new Date(2026, 11, 13, 23, 0))).toBe(monday(2026, 12, 7));
  });
  it('count whole weeks across a daylight-saving change', () => {
    expect(weeksBetween(monday(2026, 3, 2), monday(2026, 3, 9))).toBe(1);   // spring forward
    expect(weeksBetween(monday(2026, 10, 26), monday(2026, 11, 2))).toBe(1); // fall back
  });
});

describe('streaks', () => {
  const now = monday(2026, 12, 7);
  it('are dead if the target was never hit', () => expect(isStreakAlive(null, false, now)).toBe(false));
  it('survive this week and last week', () => {
    expect(isStreakAlive(now, false, now)).toBe(true);
    expect(isStreakAlive(monday(2026, 11, 30), true, now)).toBe(true);
  });
  it('survive one missed week only if the grace week is unspent', () => {
    expect(isStreakAlive(monday(2026, 11, 23), false, now)).toBe(true);
    expect(isStreakAlive(monday(2026, 11, 23), true, now)).toBe(false);
  });
  it('end after two missed weeks', () => expect(isStreakAlive(monday(2026, 11, 16), false, now)).toBe(false));
  it('are at risk when alive but this week is short of target', () => {
    const r = { currentStreak: 4, lastStreakWeek: monday(2026, 11, 30), frequencyPerWeek: 3 };
    expect(isStreakAtRisk(r, 2, now)).toBe(true);
    expect(isStreakAtRisk(r, 3, now)).toBe(false);
    expect(isStreakAtRisk({ ...r, lastStreakWeek: now }, 0, now)).toBe(false); // already hit this week
    expect(isStreakAtRisk({ ...r, currentStreak: 0 }, 0, now)).toBe(false);
  });
});

describe('quarters', () => {
  it('name the quarter a date falls in', () => {
    expect(quarterKey(new Date(2026, 0, 1))).toBe('2026-Q1');
    expect(quarterKey(new Date(2026, 11, 31))).toBe('2026-Q4');
    expect(formatQuarter('2026-Q4')).toBe('2026 Q4');
  });
  it('keep a goal in its saved quarter, or fall back to when it was created', () => {
    const g = { createdAt: new Date(2026, 4, 10).getTime() } as Goal;
    expect(goalQuarter(g)).toBe('2026-Q2');
    expect(goalQuarter({ ...g, quarter: '2026-Q4' } as Goal)).toBe('2026-Q4');
  });
});

describe('health test schedules', () => {
  it('read month lists and ignore junk', () => {
    expect([...parseMonthSchedule('3, 9,13,x,0')]).toEqual([3, 9]);
    expect(parseMonthSchedule('').size).toBe(0);
  });
  it('write months back in order', () => expect(serializeMonthSchedule(new Set([9, 3, 12]))).toBe('3,9,12'));
});
