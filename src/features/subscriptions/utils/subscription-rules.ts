import type { CustomerSubscriptionLedgerItem } from '../services/subscription-service'

export type LedgerFilterStatus = 'upcoming' | 'all' | 'delivered' | 'skipped'

export type SubscriptionMetrics = {
  totalMeals: number
  deliveredCount: number
  scheduledCount: number
  skippedCount: number
  progressPercent: number
  lastScheduledDate: string | null
}

export type CutoffOptions = {
  todayStr: string
  currentTimeStr: string
  lunchCutoff: string
  dinnerCutoff: string
}

export type CanSkipOptions = CutoffOptions & {
  skippedCount: number
  skipLimit: number
}

export type CanUndoOptions = CutoffOptions & {
  allowUndoSkip: boolean
}

/**
 * Returns true if currentTimeStr is strictly before the applicable slot cutoff.
 * For `'both'` slots, lunch cutoff governs because the first delivery is lunch.
 */
export function isWithinSlotCutoff(
  mealSlot: string,
  currentTimeStr: string,
  lunchCutoff: string,
  dinnerCutoff: string,
): boolean {
  if (mealSlot === 'dinner') {
    return currentTimeStr < dinnerCutoff
  }
  return currentTimeStr < lunchCutoff
}

/**
 * Computes delivery progress metrics and the last scheduled date from a subscription ledger.
 */
export function computeSubscriptionMetrics(
  ledger: Pick<CustomerSubscriptionLedgerItem, 'status' | 'delivery_date'>[] | undefined,
): SubscriptionMetrics {
  if (!ledger?.length) {
    return {
      totalMeals: 0,
      deliveredCount: 0,
      scheduledCount: 0,
      skippedCount: 0,
      progressPercent: 0,
      lastScheduledDate: null,
    }
  }

  const totalMeals = ledger.length
  const deliveredCount = ledger.filter((d) => d.status === 'delivered').length
  const scheduledCount = ledger.filter((d) => d.status === 'scheduled').length
  const skippedCount = ledger.filter((d) => d.status === 'skipped').length
  const progressPercent = Math.min(Math.round((deliveredCount / totalMeals) * 100), 100)

  const scheduledDays = ledger
    .filter((d) => d.status === 'scheduled')
    .map((d) => d.delivery_date)
    .sort()

  const lastScheduledDate = scheduledDays.length
    ? scheduledDays[scheduledDays.length - 1]
    : null

  return {
    totalMeals,
    deliveredCount,
    scheduledCount,
    skippedCount,
    progressPercent,
    lastScheduledDate,
  }
}

/**
 * Filters ledger items by tab status (`upcoming`, `all`, `delivered`, `skipped`).
 */
export function filterSubscriptionLedger<
  T extends Pick<CustomerSubscriptionLedgerItem, 'status' | 'delivery_date'>,
>(ledger: T[] | undefined, filterStatus: LedgerFilterStatus, todayStr: string): T[] {
  if (!ledger?.length) return []
  if (filterStatus === 'all') return ledger
  if (filterStatus === 'upcoming') {
    return ledger.filter(
      (d) =>
        d.status === 'scheduled' &&
        (d.delivery_date > todayStr || d.delivery_date === todayStr),
    )
  }
  if (filterStatus === 'delivered') {
    return ledger.filter((d) => d.status === 'delivered')
  }
  if (filterStatus === 'skipped') {
    return ledger.filter((d) => d.status === 'skipped')
  }
  return ledger
}

/**
 * Determines whether a scheduled delivery day can be skipped given skip limits and cutoffs.
 */
export function canSkipDeliveryDay(
  item: Pick<CustomerSubscriptionLedgerItem, 'status' | 'delivery_date' | 'meal_slot'>,
  options: CanSkipOptions,
): boolean {
  if (item.status !== 'scheduled') return false
  if (options.skippedCount >= options.skipLimit) return false

  if (item.delivery_date < options.todayStr) return false
  if (item.delivery_date > options.todayStr) return true

  return isWithinSlotCutoff(
    item.meal_slot,
    options.currentTimeStr,
    options.lunchCutoff,
    options.dinnerCutoff,
  )
}

/**
 * Determines whether a skipped delivery day can be restored given settings and cutoffs.
 */
export function canUndoDeliveryDay(
  item: Pick<CustomerSubscriptionLedgerItem, 'status' | 'delivery_date' | 'meal_slot'>,
  options: CanUndoOptions,
): boolean {
  if (item.status !== 'skipped') return false
  if (!options.allowUndoSkip) return false

  if (item.delivery_date < options.todayStr) return false
  if (item.delivery_date > options.todayStr) return true

  return isWithinSlotCutoff(
    item.meal_slot,
    options.currentTimeStr,
    options.lunchCutoff,
    options.dinnerCutoff,
  )
}

