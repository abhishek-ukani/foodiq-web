// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  canSkipDeliveryDay,
  canUndoDeliveryDay,
  computeSubscriptionMetrics,
  filterSubscriptionLedger,
  isWithinSlotCutoff,
} from './subscription-rules'

const TODAY = '2026-12-04'
const YESTERDAY = '2026-12-03'
const TOMORROW = '2026-12-05'
const LUNCH_CUTOFF = '10:00:00'
const DINNER_CUTOFF = '19:00:00'

describe('isWithinSlotCutoff', () => {
  it('allows lunch before lunch cutoff and blocks at/after lunch cutoff', () => {
    expect(isWithinSlotCutoff('lunch', '09:59:59', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(true)
    expect(isWithinSlotCutoff('lunch', '10:00:00', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(false)
    expect(isWithinSlotCutoff('lunch', '10:30:00', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(false)
  })

  it('allows dinner after lunch cutoff but before dinner cutoff, and blocks at/after dinner cutoff', () => {
    expect(isWithinSlotCutoff('dinner', '14:00:00', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(true)
    expect(isWithinSlotCutoff('dinner', '18:59:59', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(true)
    expect(isWithinSlotCutoff('dinner', '19:00:00', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(false)
    expect(isWithinSlotCutoff('dinner', '20:00:00', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(false)
  })

  it('governs "both" slot by lunch cutoff', () => {
    expect(isWithinSlotCutoff('both', '09:30:00', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(true)
    expect(isWithinSlotCutoff('both', '10:00:00', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(false)
    expect(isWithinSlotCutoff('both', '15:00:00', LUNCH_CUTOFF, DINNER_CUTOFF)).toBe(false)
  })
})

describe('canSkipDeliveryDay', () => {
  const baseOptions = {
    skippedCount: 0,
    skipLimit: 3,
    todayStr: TODAY,
    currentTimeStr: '09:30:00',
    lunchCutoff: LUNCH_CUTOFF,
    dinnerCutoff: DINNER_CUTOFF,
  }

  it('allows skipping a future scheduled day when skips remain', () => {
    expect(
      canSkipDeliveryDay(
        { status: 'scheduled', delivery_date: TOMORROW, meal_slot: 'lunch' },
        baseOptions,
      ),
    ).toBe(true)
  })

  it('blocks skipping when skip_limit is reached', () => {
    expect(
      canSkipDeliveryDay(
        { status: 'scheduled', delivery_date: TOMORROW, meal_slot: 'lunch' },
        { ...baseOptions, skippedCount: 3, skipLimit: 3 },
      ),
    ).toBe(false)
  })

  it('blocks skipping past, delivered, or already skipped days', () => {
    expect(
      canSkipDeliveryDay(
        { status: 'scheduled', delivery_date: YESTERDAY, meal_slot: 'lunch' },
        baseOptions,
      ),
    ).toBe(false)
    expect(
      canSkipDeliveryDay(
        { status: 'delivered', delivery_date: TOMORROW, meal_slot: 'lunch' },
        baseOptions,
      ),
    ).toBe(false)
    expect(
      canSkipDeliveryDay(
        { status: 'skipped', delivery_date: TOMORROW, meal_slot: 'lunch' },
        baseOptions,
      ),
    ).toBe(false)
  })

  it('enforces same-day lunch and dinner cutoffs', () => {
    // Before 10:00 AM: today's lunch can be skipped
    expect(
      canSkipDeliveryDay(
        { status: 'scheduled', delivery_date: TODAY, meal_slot: 'lunch' },
        { ...baseOptions, currentTimeStr: '09:45:00' },
      ),
    ).toBe(true)

    // After 10:00 AM: today's lunch cannot be skipped, but today's dinner still can
    expect(
      canSkipDeliveryDay(
        { status: 'scheduled', delivery_date: TODAY, meal_slot: 'lunch' },
        { ...baseOptions, currentTimeStr: '10:05:00' },
      ),
    ).toBe(false)
    expect(
      canSkipDeliveryDay(
        { status: 'scheduled', delivery_date: TODAY, meal_slot: 'dinner' },
        { ...baseOptions, currentTimeStr: '10:05:00' },
      ),
    ).toBe(true)

    // After 19:00: today's dinner cannot be skipped
    expect(
      canSkipDeliveryDay(
        { status: 'scheduled', delivery_date: TODAY, meal_slot: 'dinner' },
        { ...baseOptions, currentTimeStr: '19:00:00' },
      ),
    ).toBe(false)
  })
})

describe('canUndoDeliveryDay', () => {
  const baseOptions = {
    allowUndoSkip: true,
    todayStr: TODAY,
    currentTimeStr: '09:30:00',
    lunchCutoff: LUNCH_CUTOFF,
    dinnerCutoff: DINNER_CUTOFF,
  }

  it('allows undoing a future skipped day when allowUndoSkip is true', () => {
    expect(
      canUndoDeliveryDay(
        { status: 'skipped', delivery_date: TOMORROW, meal_slot: 'lunch' },
        baseOptions,
      ),
    ).toBe(true)
  })

  it('blocks undoing when allowUndoSkip is false or day is not skipped', () => {
    expect(
      canUndoDeliveryDay(
        { status: 'skipped', delivery_date: TOMORROW, meal_slot: 'lunch' },
        { ...baseOptions, allowUndoSkip: false },
      ),
    ).toBe(false)
    expect(
      canUndoDeliveryDay(
        { status: 'scheduled', delivery_date: TOMORROW, meal_slot: 'lunch' },
        baseOptions,
      ),
    ).toBe(false)
  })

  it('blocks undoing a skipped day in the past or after same-day cutoff', () => {
    expect(
      canUndoDeliveryDay(
        { status: 'skipped', delivery_date: YESTERDAY, meal_slot: 'lunch' },
        baseOptions,
      ),
    ).toBe(false)
    expect(
      canUndoDeliveryDay(
        { status: 'skipped', delivery_date: TODAY, meal_slot: 'lunch' },
        { ...baseOptions, currentTimeStr: '10:15:00' },
      ),
    ).toBe(false)
    expect(
      canUndoDeliveryDay(
        { status: 'skipped', delivery_date: TODAY, meal_slot: 'dinner' },
        { ...baseOptions, currentTimeStr: '10:15:00' },
      ),
    ).toBe(true)
  })
})

describe('computeSubscriptionMetrics', () => {
  it('returns zeroed metrics for empty or undefined ledger', () => {
    expect(computeSubscriptionMetrics(undefined)).toEqual({
      totalMeals: 0,
      deliveredCount: 0,
      scheduledCount: 0,
      skippedCount: 0,
      progressPercent: 0,
      lastScheduledDate: null,
    })
  })

  it('calculates active progress, counts, and extended lastScheduledDate', () => {
    const ledger = [
      { status: 'delivered', delivery_date: '2026-12-01' },
      { status: 'skipped', delivery_date: '2026-12-02' },
      { status: 'delivered', delivery_date: '2026-12-03' },
      { status: 'scheduled', delivery_date: '2026-12-04' },
      { status: 'scheduled', delivery_date: '2026-12-07' },
    ]

    expect(computeSubscriptionMetrics(ledger)).toEqual({
      totalMeals: 5,
      deliveredCount: 2,
      scheduledCount: 2,
      skippedCount: 1,
      progressPercent: 40,
      lastScheduledDate: '2026-12-07',
    })
  })

  it('reports 100% progress and null lastScheduledDate when subscription ends', () => {
    const completedLedger = [
      { status: 'delivered', delivery_date: '2026-12-01' },
      { status: 'delivered', delivery_date: '2026-12-02' },
      { status: 'delivered', delivery_date: '2026-12-03' },
    ]

    expect(computeSubscriptionMetrics(completedLedger)).toEqual({
      totalMeals: 3,
      deliveredCount: 3,
      scheduledCount: 0,
      skippedCount: 0,
      progressPercent: 100,
      lastScheduledDate: null,
    })
  })
})

describe('filterSubscriptionLedger', () => {
  const ledger = [
    { id: '1', status: 'delivered', delivery_date: YESTERDAY },
    { id: '2', status: 'skipped', delivery_date: TODAY },
    { id: '3', status: 'scheduled', delivery_date: TODAY },
    { id: '4', status: 'scheduled', delivery_date: TOMORROW },
    { id: '5', status: 'scheduled', delivery_date: YESTERDAY },
  ]

  it('filters upcoming to scheduled items on or after today', () => {
    const result = filterSubscriptionLedger(ledger, 'upcoming', TODAY)
    expect(result.map((r) => r.id)).toEqual(['3', '4'])
  })

  it('filters delivered, skipped, and all accurately', () => {
    expect(filterSubscriptionLedger(ledger, 'delivered', TODAY).map((r) => r.id)).toEqual(['1'])
    expect(filterSubscriptionLedger(ledger, 'skipped', TODAY).map((r) => r.id)).toEqual(['2'])
    expect(filterSubscriptionLedger(ledger, 'all', TODAY)).toHaveLength(5)
  })
})

