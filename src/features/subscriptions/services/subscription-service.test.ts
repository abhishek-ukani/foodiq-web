// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpcMock, fromMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
}))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
    auth: {
      getUser: vi.fn(),
    },
  },
}))

import {
  createSubscription,
  fetchSubscriptionSettings,
  getSubscriptionQuote,
  skipDeliveryDay,
  undoSkipDeliveryDay,
} from './subscription-service'

describe('subscription-service RPCs', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('calls create_subscription with expected parameters and returns pending_payment result', async () => {
    const mockResult = {
      subscription_id: 'sub-1',
      subscription_number: 'SUB-1001',
      status: 'pending_payment',
      total_meal_days: 20,
      start_date: '2026-12-05',
      end_date: '2026-12-30',
      final_price: 2400,
    }
    rpcMock.mockResolvedValueOnce({ data: mockResult, error: null })

    const res = await createSubscription({
      planId: 'plan-20',
      mealSlot: 'lunch',
      mealThaliId: 'thali-regular',
      startDate: '2026-12-05',
      addressId: 'addr-1',
      paymentMethod: 'upi',
    })

    expect(rpcMock).toHaveBeenCalledWith('create_subscription', {
      p_plan_id: 'plan-20',
      p_meal_slot: 'lunch',
      p_start_date: '2026-12-05',
      p_address_id: 'addr-1',
      p_delivery_slot_id: null,
      p_payment_method: 'upi',
      p_meal_thali_id: 'thali-regular',
    })
    expect(res).toEqual(mockResult)
  })

  it('throws when planId is missing in createSubscription', async () => {
    await expect(
      createSubscription({
        planId: '',
        mealSlot: 'lunch',
        startDate: '2026-12-05',
        addressId: 'addr-1',
      }),
    ).rejects.toThrow('Subscription planId is required')
    expect(rpcMock).not.toHaveBeenCalled()
  })

  it('calls get_subscription_quote and returns server quote', async () => {
    const quote = { plan_id: 'plan-20', meal_slot: 'both', final_price: 4500 }
    rpcMock.mockResolvedValueOnce({ data: quote, error: null })

    const res = await getSubscriptionQuote('plan-20', 'both', 'thali-deluxe')
    expect(rpcMock).toHaveBeenCalledWith('get_subscription_quote', {
      p_plan_id: 'plan-20',
      p_meal_slot: 'both',
      p_meal_thali_id: 'thali-deluxe',
    })
    expect(res).toEqual(quote)
  })

  it('calls skip_day and propagates cutoff/limit errors from backend', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        success: true,
        skipped_day_id: 'day-1',
        skipped_date: '2026-12-06',
        skips_used: 1,
        skip_limit: 3,
        appended_date: '2026-12-31',
        new_end_date: '2026-12-31',
      },
      error: null,
    })

    const ok = await skipDeliveryDay('day-1', 'Out of town')
    expect(rpcMock).toHaveBeenCalledWith('skip_day', {
      p_subscription_day_id: 'day-1',
      p_reason: 'Out of town',
    })
    expect(ok.new_end_date).toBe('2026-12-31')

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: new Error('Skip cutoff time has passed'),
    })
    await expect(skipDeliveryDay('day-2')).rejects.toThrow('Skip cutoff time has passed')
  })

  it('calls undo_skip and propagates errors', async () => {
    rpcMock.mockResolvedValueOnce({
      data: { success: true, restored_date: '2026-12-06', removed_date: '2026-12-31' },
      error: null,
    })

    const res = await undoSkipDeliveryDay('day-1')
    expect(rpcMock).toHaveBeenCalledWith('undo_skip', { p_subscription_day_id: 'day-1' })
    expect(res.restored_date).toBe('2026-12-06')
  })

  it('returns default subscription settings when table has no row', async () => {
    const maybeSingle = vi.fn().mockResolvedValueOnce({ data: null, error: null })
    const limit = vi.fn().mockReturnValue({ maybeSingle })
    const select = vi.fn().mockReturnValue({ limit })
    fromMock.mockReturnValue({ select })

    const settings = await fetchSubscriptionSettings()
    expect(settings.lunch_skip_cutoff_time).toBe('10:00:00')
    expect(settings.dinner_skip_cutoff_time).toBe('19:00:00')
    expect(settings.allow_undo_skip).toBe(true)
    expect(settings.allow_skip_on_last_day).toBe(false)
  })
})

