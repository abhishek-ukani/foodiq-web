import { useState, useMemo, useEffect } from 'react'
import { useNavigate, useSearchParams, Link } from 'react-router-dom'
import dayjs from 'dayjs'
import {
  Calendar,
  MapPin,
  Sparkles,
  CreditCard,
  Plus,
  ArrowRight,
  ChevronLeft,
  Sun,
  Moon,
  UtensilsCrossed,
  CheckCircle2,
  PhoneCall,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { useAddresses } from '@/features/addresses/hooks/use-addresses'
import { AddressFlowDialog } from '@/features/addresses/components/address-flow-dialog'
import {
  useActiveSubscriptionPlans,
  useActiveMealOptions,
  useSubscriptionSettings,
  useKitchenClosedDates,
  useSubscriptionQuote,
  useCreateSubscription,
} from '../hooks/use-subscriptions'
import { CURRENCY_SYMBOL, ROUTES } from '@/constants'

function formatCutoffTime(timeStr?: string | null, fallback = '10:00 AM') {
  if (!timeStr) return fallback
  const parsed = dayjs(`2000-01-01T${timeStr}`)
  return parsed.isValid() ? parsed.format('hh:mm A') : fallback
}

export function SubscriptionCheckoutPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { isAuthenticated, isLoading: authLoading } = useAuth()

  const planSlug = searchParams.get('plan') || searchParams.get('variant') || ''
  const slotParam = searchParams.get('slot')
  const mealSlot: 'lunch' | 'dinner' | 'both' =
    slotParam === 'dinner' || slotParam === 'both' ? slotParam : 'lunch'
  const thaliParam = searchParams.get('thali') || ''

  // Require authentication
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate(
        `${ROUTES.login}?returnUrl=${encodeURIComponent(window.location.pathname + window.location.search)}`,
        { replace: true },
      )
    }
  }, [authLoading, isAuthenticated, navigate])

  const { data: plans, isLoading: plansLoading } = useActiveSubscriptionPlans()
  const { data: mealOptions, isLoading: thalisLoading } = useActiveMealOptions()
  const { data: settings } = useSubscriptionSettings()
  const { data: closedDates } = useKitchenClosedDates()
  const { data: addresses, isLoading: addressesLoading } = useAddresses()

  const selectedPlan = useMemo(() => {
    if (!plans?.length) return null
    if (planSlug) {
      const match = plans.find((p) => p.slug === planSlug)
      if (match) return match
    }
    return plans[0]
  }, [plans, planSlug])

  const activeThali = useMemo(() => {
    if (!mealOptions?.length) return null
    if (thaliParam) {
      const match = mealOptions.find((t) => t.id === thaliParam)
      if (match) return match
    }
    return mealOptions[0]
  }, [mealOptions, thaliParam])

  const selectedThaliId = activeThali?.id || ''

  const [selectedAddressId, setSelectedAddressId] = useState<string>('')
  const [startDate, setStartDate] = useState<string>('')
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'cash'>('upi')
  const [addressDialogOpen, setAddressDialogOpen] = useState(false)
  const [agreedToTerms, setAgreedToTerms] = useState(true)
  const [submittedRequest, setSubmittedRequest] = useState<{
    subscriptionNumber?: string
    planName: string
    thaliName: string
    slotLabel: string
    startDate: string
  } | null>(null)

  // Auto-pick default address
  useEffect(() => {
    if (addresses?.length && !selectedAddressId) {
      const def = addresses.find((a) => a.is_default) || addresses[0]
      setSelectedAddressId(def.id)
    }
  }, [addresses, selectedAddressId])

  // Calculate default valid start date
  useEffect(() => {
    if (settings && selectedPlan && !startDate) {
      const minLead = settings.min_lead_days ?? 1
      let candidate = dayjs().add(minLead, 'day')

      const allowedDays = selectedPlan.delivery_days || [1, 2, 3, 4, 5]
      const closedSet = new Set(closedDates || [])

      for (let i = 0; i < 14; i++) {
        const dStr = candidate.format('YYYY-MM-DD')
        const dayOfWeek = candidate.day() === 0 ? 7 : candidate.day()

        if (
          selectedPlan.schedule_type === 'every_other_day' ||
          allowedDays.includes(dayOfWeek)
        ) {
          if (!closedSet.has(dStr)) {
            setStartDate(dStr)
            break
          }
        }
        candidate = candidate.add(1, 'day')
      }
    }
  }, [settings, selectedPlan, closedDates, startDate])

  // Server quote query
  const { data: quote, isLoading: quoteLoading } = useSubscriptionQuote(
    selectedPlan?.id,
    mealSlot,
    selectedThaliId,
  )

  const createMutation = useCreateSubscription()

  const slotLabel =
    mealSlot === 'lunch'
      ? 'Lunch (12:00 PM – 01:30 PM)'
      : mealSlot === 'dinner'
        ? 'Dinner (07:00 PM – 08:30 PM)'
        : 'Both Meals (Lunch & Dinner)'

  const SlotIcon = mealSlot === 'lunch' ? Sun : mealSlot === 'dinner' ? Moon : UtensilsCrossed

  const handleConfirmSubscription = async () => {
    if (!selectedPlan || !selectedAddressId || !startDate) return

    const res: any = await createMutation.mutateAsync({
      planId: selectedPlan.id,
      mealSlot,
      mealThaliId: selectedThaliId || null,
      startDate,
      addressId: selectedAddressId,
      deliverySlotId: null,
      paymentMethod,
    })

    setSubmittedRequest({
      subscriptionNumber: res?.subscription_number,
      planName: selectedPlan.name,
      thaliName: quote?.meal_thali_name || activeThali?.name || 'Regular Thali',
      slotLabel,
      startDate,
    })
  }

  const minDateStr = dayjs()
    .add(settings?.min_lead_days ?? 1, 'day')
    .format('YYYY-MM-DD')
  const maxDateStr = dayjs()
    .add(settings?.max_start_lead_days ?? 30, 'day')
    .format('YYYY-MM-DD')

  if (plansLoading || authLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-4">
        <Skeleton className="h-8 w-60" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )
  }

  if (!selectedPlan) {
    return (
      <div className="max-w-md mx-auto text-center py-16 px-4 space-y-4">
        <p className="text-muted-foreground text-sm">Subscription plan not found.</p>
        <Button asChild className="min-h-[44px]">
          <Link to={ROUTES.plans}>Browse Meal Plans</Link>
        </Button>
      </div>
    )
  }

  if (submittedRequest) {
    return (
      <div className="min-h-[75vh] bg-background flex items-center justify-center px-4 py-12">
        <Card className="max-w-lg w-full border-2 border-primary/25 shadow-sm">
          <CardContent className="p-6 sm:p-8 text-center space-y-5">
            <div className="mx-auto size-14 rounded-full bg-amber-100 dark:bg-amber-950/40 flex items-center justify-center text-amber-600">
              <CheckCircle2 className="size-8" />
            </div>

            <div className="space-y-1.5">
              <Badge
                variant="outline"
                className="bg-amber-50 text-amber-700 border-amber-300 font-semibold text-xs"
              >
                Request Under Review • Offline Payment
              </Badge>
              <h1 className="font-display text-2xl font-extrabold text-foreground pt-1">
                Subscription Request Sent!
              </h1>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Thank you for choosing FoodIQ. Our team will contact you shortly on your registered
                phone number to confirm payment ({paymentMethod === 'upi' ? 'UPI / QR' : 'Cash'}) and
                finalize your delivery schedule.
              </p>
            </div>

            <div className="rounded-xl bg-muted/50 border p-4 text-left text-xs space-y-2">
              {submittedRequest.subscriptionNumber && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Request ID</span>
                  <span className="font-mono font-bold text-foreground">
                    {submittedRequest.subscriptionNumber}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-muted-foreground">Plan</span>
                <span className="font-semibold text-foreground">{submittedRequest.planName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Meal Option</span>
                <span className="font-semibold text-foreground">{submittedRequest.thaliName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Delivery Slot</span>
                <span className="font-semibold text-foreground">{submittedRequest.slotLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Requested Start Date</span>
                <span className="font-semibold text-foreground">
                  {dayjs(submittedRequest.startDate).format('ddd, MMM D, YYYY')}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button asChild className="flex-1 min-h-[44px] gap-1.5">
                <Link to={ROUTES.mySubscription}>
                  View My Subscriptions
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="flex-1 min-h-[44px]">
                <Link to={ROUTES.plans}>Back to Plans</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  const lunchCutoff = formatCutoffTime(settings?.lunch_skip_cutoff_time, '10:00 AM')
  const dinnerCutoff = formatCutoffTime(settings?.dinner_skip_cutoff_time, '07:00 PM')

  return (
    <div className="min-h-screen bg-background pb-12 pt-5">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        {/* Header & Breadcrumb */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <Button variant="ghost" size="sm" asChild className="gap-1 text-xs -ml-2 min-h-[44px] sm:min-h-[36px]">
              <Link to={ROUTES.plans}>
                <ChevronLeft className="size-4" />
                Back to Plans
              </Link>
            </Button>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground">
              Complete Your Subscription
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              Review your selected plan, pick a start date &amp; address, and submit your request.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ── LEFT 7 COLUMNS: COMPACT CONFIGURATION ── */}
          <div className="lg:col-span-7 space-y-4">
            {/* 1. Selected Plan, Meal & Slot Summary (Read-only from /plans) */}
            <Card className="border-2 border-primary/20 bg-card">
              <CardHeader className="p-4 pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="font-display text-xl font-bold">
                        {selectedPlan.name}
                      </CardTitle>
                      {selectedPlan.discount_percentage > 0 && (
                        <Badge variant="default" className="bg-emerald-600 font-bold text-xs">
                          {selectedPlan.discount_percentage}% OFF
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {selectedPlan.duration_meal_days} meal-days validity • Up to{' '}
                      {selectedPlan.skip_limit} delivery skips allowed
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    asChild
                    className="text-xs shrink-0 min-h-[44px] sm:min-h-[36px]"
                  >
                    <Link to={ROUTES.plans}>Change</Link>
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="p-4 pt-0 space-y-3">
                {/* Pre-selected Meal & Timing chips */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex items-center gap-2.5 rounded-xl bg-muted/50 border px-3 py-2.5">
                    <UtensilsCrossed className="size-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                        Selected Meal
                      </p>
                      {thalisLoading ? (
                        <Skeleton className="h-4 w-28 mt-0.5" />
                      ) : (
                        <p className="text-xs font-bold text-foreground truncate">
                          {activeThali?.name || 'Regular Thali'}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 rounded-xl bg-muted/50 border px-3 py-2.5">
                    <SlotIcon className="size-4 text-primary shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                        Delivery Timing
                      </p>
                      <p className="text-xs font-bold text-foreground truncate">{slotLabel}</p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/20 px-2.5 py-1 rounded-lg border border-emerald-200/50">
                    <Sparkles className="size-3.5 text-emerald-600 shrink-0" />
                    <span>Complimentary snack every meal 🥟</span>
                  </div>
                  {selectedPlan.has_weekly_sweet && (
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/20 px-2.5 py-1 rounded-lg border border-amber-200/50">
                      <Sparkles className="size-3.5 text-amber-600 shrink-0" />
                      <span>Weekly homemade sweet 🍬</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* 2. Start Date & Preferred Offline Payment (Side-by-side on desktop) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Card>
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <Calendar className="size-4 text-primary" />
                    Start Date
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Lead time: {settings?.min_lead_days ?? 1} day(s) minimum.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-1 space-y-2">
                  <Input
                    type="date"
                    min={minDateStr}
                    max={maxDateStr}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full text-xs min-h-[44px]"
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Dates align automatically with your plan&apos;s delivery schedule.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="p-4 pb-2">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <CreditCard className="size-4 text-primary" />
                    Preferred Payment (Offline)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    No online charge now — pay after confirmation.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-4 pt-1 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <label
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer min-h-[44px] ${
                        paymentMethod === 'upi'
                          ? 'border-primary bg-primary/5 font-semibold text-foreground'
                          : 'border-border text-muted-foreground hover:bg-muted/30'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        value="upi"
                        checked={paymentMethod === 'upi'}
                        onChange={() => setPaymentMethod('upi')}
                        className="text-primary focus:ring-primary size-4 shrink-0"
                      />
                      <span>UPI / QR</span>
                    </label>

                    <label
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer min-h-[44px] ${
                        paymentMethod === 'cash'
                          ? 'border-primary bg-primary/5 font-semibold text-foreground'
                          : 'border-border text-muted-foreground hover:bg-muted/30'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        value="cash"
                        checked={paymentMethod === 'cash'}
                        onChange={() => setPaymentMethod('cash')}
                        className="text-primary focus:ring-primary size-4 shrink-0"
                      />
                      <span>Cash</span>
                    </label>
                  </div>
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                    <PhoneCall className="size-3.5 text-primary shrink-0" />
                    <span>Our team will contact you to collect payment.</span>
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* 3. Delivery Address Selection */}
            <Card>
              <CardHeader className="p-4 pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <MapPin className="size-4 text-primary" />
                      Delivery Address
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Hot tiffins will be delivered to this location in Ahmedabad.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setAddressDialogOpen(true)}
                    className="gap-1 text-xs min-h-[44px] sm:min-h-[36px] border-primary/40 text-primary shrink-0"
                  >
                    <Plus className="size-3.5" />
                    Add Address
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="p-4 pt-1">
                {addressesLoading ? (
                  <Skeleton className="h-20 w-full rounded-xl" />
                ) : addresses && addresses.length > 0 ? (
                  <RadioGroup
                    value={selectedAddressId}
                    onValueChange={setSelectedAddressId}
                    className="space-y-2"
                  >
                    {addresses.map((addr) => {
                      const isSelected = selectedAddressId === addr.id
                      return (
                        <label
                          key={addr.id}
                          className={`flex items-start gap-3 p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                            isSelected
                              ? 'border-primary bg-primary/5 font-medium'
                              : 'border-border hover:bg-muted/30 text-muted-foreground'
                          }`}
                        >
                          <RadioGroupItem value={addr.id} className="mt-0.5" />
                          <div className="space-y-0.5 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-foreground">
                                {addr.contact_name}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                • {addr.contact_phone}
                              </span>
                              {addr.is_default && (
                                <Badge variant="secondary" className="text-[10px] py-0 px-1.5">
                                  Default
                                </Badge>
                              )}
                            </div>
                            <p className="text-foreground/90 leading-tight">
                              {addr.address_line1}
                              {addr.address_line2 ? `, ${addr.address_line2}` : ''}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {addr.landmark ? `Near ${addr.landmark}, ` : ''}
                              {addr.city} {addr.pincode}
                            </p>
                          </div>
                        </label>
                      )
                    })}
                  </RadioGroup>
                ) : (
                  <div className="py-5 text-center space-y-2">
                    <p className="text-xs text-muted-foreground">No saved addresses found.</p>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setAddressDialogOpen(true)}
                      className="gap-1 text-xs min-h-[44px]"
                    >
                      <Plus className="size-3.5" />
                      Add Delivery Address
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* ── RIGHT 5 COLUMNS: WIDER SUBSCRIPTION SUMMARY & SUBMIT ── */}
          <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-24">
            <Card className="border-2 border-primary/30 shadow-sm bg-card">
              <CardHeader className="p-5 pb-3">
                <CardTitle className="text-lg font-bold">Subscription Summary</CardTitle>
                <CardDescription className="text-xs">
                  Server-calculated authoritative quote
                </CardDescription>
              </CardHeader>

              <CardContent className="p-5 pt-1 space-y-4">
                {quoteLoading ? (
                  <div className="space-y-2.5 py-3">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/4" />
                    <Skeleton className="h-6 w-full mt-2" />
                  </div>
                ) : quote ? (
                  <div className="space-y-2.5 text-xs sm:text-[13px]">
                    <div className="flex items-center justify-between gap-4 text-muted-foreground">
                      <span>Meal Option</span>
                      <span className="font-semibold text-foreground text-right">
                        {quote.meal_thali_name || activeThali?.name || 'Regular Thali'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 text-muted-foreground">
                      <span>Plan Duration</span>
                      <span className="font-semibold text-foreground text-right">
                        {quote.duration_meal_days} Meal-Days
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 text-muted-foreground">
                      <span>Meals per Day</span>
                      <span className="font-semibold text-foreground text-right">
                        {mealSlot === 'both' ? '2 (Lunch + Dinner)' : '1 Meal'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 text-muted-foreground">
                      <span>Base Meal Rate</span>
                      <span className="font-semibold text-foreground text-right">
                        {CURRENCY_SYMBOL}
                        {quote.base_mrp || quote.base_thali_price} / meal
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 text-muted-foreground">
                      <span>Original Subtotal</span>
                      <span className="line-through text-right">
                        {CURRENCY_SYMBOL}
                        {Math.round(quote.original_price).toLocaleString('en-IN')}
                      </span>
                    </div>

                    {quote.discount_amount > 0 && (
                      <div className="flex items-center justify-between gap-4 text-emerald-600 font-semibold">
                        <span>Plan Discount ({quote.discount_percentage}%)</span>
                        <span className="text-right">
                          -{CURRENCY_SYMBOL}
                          {Math.round(quote.discount_amount).toLocaleString('en-IN')}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-4 text-muted-foreground">
                      <span>Complimentary Snack</span>
                      <span className="text-emerald-600 font-semibold text-right">
                        Included (FREE)
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-4 text-muted-foreground">
                      <span>Delivery Fee</span>
                      <span className="text-emerald-600 font-bold text-right">FREE</span>
                    </div>

                    <div className="pt-3 border-t flex justify-between items-baseline gap-4">
                      <div>
                        <span className="font-bold text-sm text-foreground">Total Payable</span>
                        {quote.discount_amount > 0 && (
                          <p className="text-[11px] text-emerald-600 font-medium">
                            You save {CURRENCY_SYMBOL}
                            {Math.round(quote.discount_amount).toLocaleString('en-IN')} on this plan
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <span className="font-display text-2xl font-extrabold text-foreground">
                          {CURRENCY_SYMBOL}
                          {Math.round(quote.final_price).toLocaleString('en-IN')}
                        </span>
                        <p className="text-[11px] text-muted-foreground">
                          ≈ {CURRENCY_SYMBOL}
                          {Math.round(
                            quote.final_price /
                              (mealSlot === 'both'
                                ? quote.duration_meal_days * 2
                                : quote.duration_meal_days),
                          )}{' '}
                          / meal
                        </p>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Offline review notice */}
                <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/80 p-3 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                  <span className="font-semibold">Offline Payment &amp; Review:</span> Submitting
                  creates a subscription request under review. Our team will reach out to collect
                  payment and activate your meals.
                </div>

                {/* Terms agreement */}
                <div className="pt-1 border-t text-[11px] text-muted-foreground">
                  <label className="flex items-start gap-2.5 cursor-pointer py-1">
                    <input
                      type="checkbox"
                      checked={agreedToTerms}
                      onChange={(e) => setAgreedToTerms(e.target.checked)}
                      className="mt-0.5 rounded text-primary focus:ring-primary size-4 shrink-0"
                    />
                    <span>
                      I agree to the FoodIQ subscription policy. I can skip meals on delivery day
                      before the slot cutoff ({lunchCutoff} Lunch / {dinnerCutoff} Dinner) to extend
                      my plan.
                    </span>
                  </label>
                </div>

                <Button
                  size="lg"
                  disabled={
                    !selectedAddressId ||
                    !startDate ||
                    !agreedToTerms ||
                    createMutation.isPending ||
                    quoteLoading
                  }
                  onClick={handleConfirmSubscription}
                  className="w-full gap-2 font-bold text-sm bg-primary text-primary-foreground min-h-[48px] shadow-sm hover:bg-primary/95"
                >
                  {createMutation.isPending ? (
                    'Submitting Request...'
                  ) : (
                    <>
                      <span>Submit Subscription Request</span>
                      <ArrowRight className="size-4" />
                    </>
                  )}
                </Button>

                <p className="text-[11px] text-center text-muted-foreground">
                  🔒 Safe &amp; verified Ahmedabad homemade tiffin service.
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Add New Address Dialog Flow */}
      <AddressFlowDialog
        open={addressDialogOpen}
        onOpenChange={setAddressDialogOpen}
        onSaved={(newAddress) => {
          if (newAddress) {
            setSelectedAddressId(newAddress.id)
          }
          setAddressDialogOpen(false)
        }}
      />
    </div>
  )
}
