'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ShellLayout } from '@/components/ShellLayout';
import { ModalShell } from '@/components/ModalShell';
import { api } from '@/lib/api-client';
import { getFullDictionary, getStoredLocale, type Locale } from '@/lib/i18n';
import { formatPaise } from '@grievease/contracts';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Badge,
} from '@grievease/ui';
import {
  Plus,
  Edit2,
  Calendar,
  Clock,
  Shield,
  AlertTriangle,
  CheckCircle,
  XCircle,
  FileText,
  Ban,
  Settings,
  RefreshCw,
  Search,
  DollarSign,
  Users,
  Image as ImageIcon,
  Check,
  AlertCircle,
} from 'lucide-react';

interface WeekdayHours {
  open: string;
  close: string;
  enabled: boolean;
}

const defaultOpeningHours: Record<string, WeekdayHours> = {
  mon: { open: '06:00', close: '22:00', enabled: true },
  tue: { open: '06:00', close: '22:00', enabled: true },
  wed: { open: '06:00', close: '22:00', enabled: true },
  thu: { open: '06:00', close: '22:00', enabled: true },
  fri: { open: '06:00', close: '22:00', enabled: true },
  sat: { open: '06:00', close: '22:00', enabled: true },
  sun: { open: '06:00', close: '22:00', enabled: true },
};

const initialFormValues = {
  type: 'CLUBHOUSE',
  name_en: '',
  name_hi: '',
  description_en: '',
  description_hi: '',
  rules_text_en: '',
  rules_text_hi: '',
  mode: 'EXCLUSIVE',
  capacity_total: 1,
  slot_minutes: 60,
  min_slots: 1,
  max_slots: 4,
  advance_days_max: 30,
  min_notice_hours: 2,
  max_bookings_per_flat_per_week: 2,
  max_guests: 10,
  fee_mode: 'NONE',
  fee_rupees: '0',
  deposit_rupees: '0',
  fee_collection: 'COLLECT_BEFORE_CONFIRM',
  hold_hours: 24,
  requires_approval: false,
  cancellation_free_hours: 24,
  cancellation_fee_percent: 10,
  open_hours: defaultOpeningHours,
  photo_keys: [] as string[],
  photos_text: '',
  active: true,
};

export default function AdminAmenitiesPage() {
  const [locale, setLocale] = useState<Locale>('en');
  const [amenities, setAmenities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editingAmenity, setEditingAmenity] = useState<any | null>(null);
  const [showBlackoutModal, setShowBlackoutModal] = useState(false);
  const [selectedForBlackout, setSelectedForBlackout] = useState<any | null>(null);

  // Form states
  const [langTab, setLangTab] = useState<'en' | 'hi'>('en');
  const [formData, setFormData] = useState<typeof initialFormValues>(initialFormValues);
  const [isDirty, setIsDirty] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [validationSummary, setValidationSummary] = useState<string | null>(null);

  // Blackout form state
  const [blackoutData, setBlackoutData] = useState({
    from: '',
    to: '',
    reason: '',
  });

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocale(getStoredLocale());
    const onLocaleChange = () => setLocale(getStoredLocale());
    window.addEventListener('grievease_locale_change', onLocaleChange);
    return () => window.removeEventListener('grievease_locale_change', onLocaleChange);
  }, []);

  const dict = getFullDictionary(locale);
  const t = dict.adminAmenities || {
    createTitle: 'Create New Facility',
    editTitle: 'Edit Facility',
    subtitle: 'Configure details, rules, pricing, hours, and blackout schedules.',
    tabEnglish: 'English (EN)',
    tabHindi: 'Hindi (HI)',
    sectionBasic: 'Basic Details',
    sectionBooking: 'Booking Rules',
    sectionPricing: 'Pricing & Payment',
    sectionCancellation: 'Cancellation Policy',
    sectionHours: 'Opening Hours',
    sectionBlackout: 'Blackout & Maintenance',
    sectionPhotos: 'Facility Photos',
    facilityName: 'Facility Name',
    facilityDescription: 'Description',
    rulesGuidelines: 'Rules & Guidelines',
    type: 'Facility Type',
    bookingMode: 'Booking Mode',
    modeExclusive: 'One flat books the whole facility',
    modeCapacity: 'Several flats share it, up to the capacity',
    totalCapacity: 'Total Capacity',
    maxPeopleAllowed: 'Max People Allowed',
    slotMinutes: 'Slot Duration (minutes)',
    minSlots: 'Minimum Slots Per Booking',
    maxSlots: 'Maximum Slots Per Booking',
    advanceDaysMax: 'Advance Booking Window (days)',
    minNoticeHours: 'Minimum Notice (hours)',
    maxBookingsWeek: 'Max Bookings / Flat / Week',
    maxGuests: 'Max External Guests',
    feeMode: 'Fee Mode',
    feeFree: 'Free (No Fee)',
    feePerSlot: 'Per Slot',
    feePerBooking: 'Per Booking',
    feeAmount: 'Fee Amount (₹)',
    depositAmount: 'Security Deposit (₹)',
    feeCollection: 'Fee Collection Mode',
    collectionBeforeConfirm: 'Collect at office before confirmation',
    collectionNextBill: "Debit to flat's next maintenance bill",
    holdHours: 'Unpaid Hold Window (hours)',
    requiresApproval: 'Requires Admin Approval before confirmation',
    cancellationFreeHours: 'Free Cancellation Cutoff (hours before slot)',
    cancellationFeePercent: 'Late Cancellation Fee (%)',
    weekdayMonday: 'Monday',
    weekdayTuesday: 'Tuesday',
    weekdayWednesday: 'Wednesday',
    weekdayThursday: 'Thursday',
    weekdayFriday: 'Friday',
    weekdaySaturday: 'Saturday',
    weekdaySunday: 'Sunday',
    openTime: 'Open Time',
    closeTime: 'Close Time',
    closedThisDay: 'Closed this day',
    blackoutNotice: 'Add temporary maintenance periods when the facility cannot be booked by residents.',
    scheduleBlackout: 'Schedule Blackout',
    photoUploadHelp: 'Add photo URLs for resident previews (one per line).',
    saveSuccess: 'Facility saved successfully!',
    saveError: 'Failed to save facility.',
    validationRequiredNameEn: 'Facility Name (EN) is required (min 2 characters).',
    validationRequiredNameHi: 'Facility Name (HI) is required (min 2 characters).',
    validationCapacity: 'Capacity must be at least 1 person.',
    validationMinMaxSlots: 'Maximum slots cannot be less than minimum slots.',
  };

  const loadAmenities = async () => {
    setLoading(true);
    try {
      const data = await api.getAmenities();
      if (Array.isArray(data)) setAmenities(data);
    } catch (err: any) {
      console.warn('Failed to load amenities', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAmenities();
  }, []);

  const openCreateModal = () => {
    setEditingAmenity(null);
    setFormData(initialFormValues);
    setIsDirty(false);
    setFieldErrors({});
    setValidationSummary(null);
    setErrorMsg(null);
    setLangTab('en');
    setShowModal(true);
  };

  const openEditModal = (a: any) => {
    setEditingAmenity(a);
    const photos = Array.isArray(a.photo_keys) ? a.photo_keys : Array.isArray(a.photoKeys) ? a.photoKeys : [];
    setFormData({
      type: a.type || 'CLUBHOUSE',
      name_en: a.name_en || a.nameEn || a.name || '',
      name_hi: a.name_hi || a.nameHi || '',
      description_en: a.description_en || a.descriptionEn || a.description || '',
      description_hi: a.description_hi || a.descriptionHi || '',
      rules_text_en: a.rules_text_en || a.rulesEn || a.rules_text || '',
      rules_text_hi: a.rules_text_hi || a.rulesHi || '',
      mode: a.mode || 'EXCLUSIVE',
      capacity_total: a.capacity_total || a.capacityTotal || 1,
      slot_minutes: a.slot_minutes || a.slotMinutes || 60,
      min_slots: a.min_slots || a.minSlots || 1,
      max_slots: a.max_slots || a.maxSlots || 4,
      advance_days_max: a.advance_days_max || a.advanceDaysMax || 30,
      min_notice_hours: a.min_notice_hours || a.minNoticeHours || 2,
      max_bookings_per_flat_per_week: a.max_bookings_per_flat_per_week || a.maxBookingsPerFlatPerWeek || 2,
      max_guests: a.max_guests || a.maxGuests || 10,
      fee_mode: a.fee_mode || a.feeMode || 'NONE',
      fee_rupees: String((a.fee_paise || a.feePaise || 0) / 100),
      deposit_rupees: String((a.deposit_paise || a.depositPaise || 0) / 100),
      fee_collection: a.fee_collection || a.feeCollection || 'COLLECT_BEFORE_CONFIRM',
      hold_hours: a.hold_hours || a.holdHours || 24,
      requires_approval: Boolean(a.requires_approval ?? a.requiresApproval),
      cancellation_free_hours: a.cancellation_free_hours || a.cancellationFreeHours || 24,
      cancellation_fee_percent: a.cancellation_fee_percent || a.cancellationFeePercent || 10,
      open_hours: a.open_hours || a.openHours || defaultOpeningHours,
      photo_keys: photos,
      photos_text: photos.join('\n'),
      active: a.active !== false,
    });
    setIsDirty(false);
    setFieldErrors({});
    setValidationSummary(null);
    setErrorMsg(null);
    setLangTab('en');
    setShowModal(true);
  };

  const updateField = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setIsDirty(true);
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const updateWeekdayHours = (day: string, key: keyof WeekdayHours, val: any) => {
    setIsDirty(true);
    setFormData((prev) => {
      const current = prev.open_hours?.[day] || { open: '06:00', close: '22:00', enabled: true };
      return {
        ...prev,
        open_hours: {
          ...prev.open_hours,
          [day]: { ...current, [key]: val },
        },
      };
    });
  };

  const validateForm = () => {
    const errors: Record<string, string> = {};

    if (!formData.name_en || formData.name_en.trim().length < 2) {
      errors.name_en = t.validationRequiredNameEn;
    }
    if (!formData.name_hi || formData.name_hi.trim().length < 2) {
      errors.name_hi = t.validationRequiredNameHi;
    }
    if (Number(formData.capacity_total) < 1) {
      errors.capacity_total = t.validationCapacity;
    }
    if (Number(formData.max_slots) < Number(formData.min_slots)) {
      errors.max_slots = t.validationMinMaxSlots;
    }
    if (Number(formData.cancellation_fee_percent) < 0 || Number(formData.cancellation_fee_percent) > 100) {
      errors.cancellation_fee_percent = 'Percentage must be between 0 and 100';
    }

    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      const errorCount = Object.keys(errors).length;
      const firstKey = Object.keys(errors)[0];
      setValidationSummary(
        locale === 'hi'
          ? `कृपया सहेजने से पहले ${errorCount} त्रुटियां ठीक करें`
          : `Please fix ${errorCount} error(s) before saving`
      );

      // If error is in the other language tab, switch tab
      if (firstKey === 'name_hi' && langTab !== 'hi') {
        setLangTab('hi');
      } else if (firstKey === 'name_en' && langTab !== 'en') {
        setLangTab('en');
      }

      // Scroll to and focus the first invalid element
      setTimeout(() => {
        const el = document.getElementById(`field-${firstKey}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus();
        }
      }, 60);

      return false;
    }

    setValidationSummary(null);
    return true;
  };

  const handleSaveAmenity = async (e: React.FormEvent | React.MouseEvent) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }

    if (!validateForm()) {
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const photosList = formData.photos_text
      ? formData.photos_text
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
      : formData.photo_keys || [];

    const payload = {
      type: formData.type,
      nameEn: formData.name_en,
      nameHi: formData.name_hi || formData.name_en,
      name_en: formData.name_en,
      name_hi: formData.name_hi || formData.name_en,
      descriptionEn: formData.description_en || undefined,
      descriptionHi: formData.description_hi || undefined,
      description_en: formData.description_en || undefined,
      description_hi: formData.description_hi || undefined,
      rulesEn: formData.rules_text_en || undefined,
      rulesHi: formData.rules_text_hi || undefined,
      rules_text_en: formData.rules_text_en || undefined,
      rules_text_hi: formData.rules_text_hi || undefined,
      mode: formData.mode,
      capacityTotal: Number(formData.capacity_total),
      capacity_total: Number(formData.capacity_total),
      slotMinutes: Number(formData.slot_minutes),
      slot_minutes: Number(formData.slot_minutes),
      minSlots: Number(formData.min_slots),
      min_slots: Number(formData.min_slots),
      maxSlots: Number(formData.max_slots),
      max_slots: Number(formData.max_slots),
      advanceDaysMax: Number(formData.advance_days_max),
      advance_days_max: Number(formData.advance_days_max),
      minNoticeHours: Number(formData.min_notice_hours),
      min_notice_hours: Number(formData.min_notice_hours),
      maxBookingsPerFlatPerWeek: Number(formData.max_bookings_per_flat_per_week),
      max_bookings_per_flat_per_week: Number(formData.max_bookings_per_flat_per_week),
      maxGuests: Number(formData.max_guests),
      max_guests: Number(formData.max_guests),
      feeMode: formData.fee_mode,
      fee_mode: formData.fee_mode,
      feePaise: Math.round(Number(formData.fee_rupees || 0) * 100),
      fee_paise: Math.round(Number(formData.fee_rupees || 0) * 100),
      depositPaise: Math.round(Number(formData.deposit_rupees || 0) * 100),
      deposit_paise: Math.round(Number(formData.deposit_rupees || 0) * 100),
      feeCollection: formData.fee_collection,
      fee_collection: formData.fee_collection,
      holdHours: Number(formData.hold_hours || 24),
      hold_hours: Number(formData.hold_hours || 24),
      requiresApproval: Boolean(formData.requires_approval),
      requires_approval: Boolean(formData.requires_approval),
      cancellationFreeHours: Number(formData.cancellation_free_hours),
      cancellation_free_hours: Number(formData.cancellation_free_hours),
      cancellationFeePercent: Number(formData.cancellation_fee_percent),
      cancellation_fee_percent: Number(formData.cancellation_fee_percent),
      openHours: formData.open_hours,
      open_hours: formData.open_hours,
      photoKeys: photosList,
      photo_keys: photosList,
      active: Boolean(formData.active),
    };

    try {
      if (editingAmenity) {
        await api.updateAdminAmenity(editingAmenity.id, payload);
        setSuccessMsg(t.saveSuccess || 'Facility updated successfully!');
      } else {
        await api.createAdminAmenity(payload);
        setSuccessMsg(t.saveSuccess || 'Facility created successfully!');
      }
      setIsDirty(false);
      setShowModal(false);
      loadAmenities();
    } catch (err: any) {
      setErrorMsg(err.message || t.saveError || 'Failed to save amenity.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBlackout = async (e: React.FormEvent | React.MouseEvent) => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }
    if (!selectedForBlackout) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await api.addAmenityBlackout(selectedForBlackout.id, {
        from: new Date(blackoutData.from).toISOString(),
        to: new Date(blackoutData.to).toISOString(),
        reason: blackoutData.reason,
      });
      setSuccessMsg('Maintenance blackout period added.');
      setShowBlackoutModal(false);
      setBlackoutData({ from: '', to: '', reason: '' });
      loadAmenities();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to add blackout period.');
    } finally {
      setSaving(false);
    }
  };

  const filteredAmenities = amenities.filter((a) => {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return (
      (a.name && a.name.toLowerCase().includes(q)) ||
      (a.name_en && a.name_en.toLowerCase().includes(q)) ||
      (a.name_hi && a.name_hi.toLowerCase().includes(q)) ||
      (a.type && a.type.toLowerCase().includes(q))
    );
  });

  const weekdays = [
    { key: 'mon', label: t.weekdayMonday || 'Monday' },
    { key: 'tue', label: t.weekdayTuesday || 'Tuesday' },
    { key: 'wed', label: t.weekdayWednesday || 'Wednesday' },
    { key: 'thu', label: t.weekdayThursday || 'Thursday' },
    { key: 'fri', label: t.weekdayFriday || 'Friday' },
    { key: 'sat', label: t.weekdaySaturday || 'Saturday' },
    { key: 'sun', label: t.weekdaySunday || 'Sunday' },
  ];

  return (
    <ShellLayout activeNav="admin-amenities">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
          <div>
            <div className="flex items-center gap-3">
              <span className="p-3 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 rounded-xl">
                <Calendar className="w-6 h-6" />
              </span>
              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  {dict.amenities?.title || 'Amenities Management'}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {t.subtitle}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/admin/amenities/reports"
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl font-medium text-sm transition"
            >
              Reports & Utilisation
            </Link>
            <button
              type="button"
              data-testid="add-amenity-btn"
              onClick={openCreateModal}
              className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white rounded-xl font-semibold text-sm transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              Add Facility
            </button>
          </div>
        </div>

        {/* Success / Error alerts */}
        {successMsg && (
          <div
            role="status"
            className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 rounded-xl text-sm font-semibold flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <CheckCircle className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </div>
            <button
              onClick={() => setSuccessMsg(null)}
              className="text-emerald-600 hover:text-emerald-800 dark:text-emerald-400 p-1 rounded"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        )}
        {errorMsg && (
          <div
            role="alert"
            className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300 rounded-xl text-sm font-semibold flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              onClick={() => setErrorMsg(null)}
              className="text-rose-600 hover:text-rose-800 dark:text-rose-400 p-1 rounded"
            >
              <XCircle className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Search Bar */}
        <div className="flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search amenities by name, type..."
              className="pl-9 pr-4 py-2 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 w-full"
            />
          </div>
          <button
            onClick={loadAmenities}
            aria-label="Refresh amenities list"
            className="p-2 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-slate-600 dark:text-slate-400 transition"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Amenities List */}
        {loading ? (
          <div className="p-12 text-center text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-indigo-500 mb-3" />
            <p className="font-medium">Loading society amenities...</p>
          </div>
        ) : filteredAmenities.length === 0 ? (
          <div className="p-12 text-center text-slate-500 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
            <Calendar className="w-12 h-12 mx-auto text-slate-300 mb-3" />
            <p className="font-semibold text-slate-700 dark:text-slate-200 text-base">No amenities configured yet</p>
            <p className="text-xs text-slate-400 mt-1">
              Click "Add Facility" above to set up clubhouse, swimming pool, gymnasium, or sports courts.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredAmenities.map((a) => (
              <Card
                key={a.id}
                className={`border shadow-sm transition hover:shadow-md ${
                  a.active ? 'border-slate-200 dark:border-slate-800' : 'border-slate-200 bg-slate-50/50 opacity-75'
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-0.5 rounded-md">
                      {a.type}
                    </span>
                    <Badge variant={a.active ? 'default' : 'neutral'} className="text-xs">
                      {a.active ? 'ACTIVE' : 'INACTIVE'}
                    </Badge>
                  </div>
                  <CardTitle className="text-lg font-bold text-slate-900 dark:text-white mt-2">
                    {locale === 'hi' && a.name_hi ? a.name_hi : a.name_en || a.name}
                  </CardTitle>
                  <CardDescription className="text-xs line-clamp-2">
                    {locale === 'hi' && a.description_hi
                      ? a.description_hi
                      : a.description_en || a.description || 'No description provided.'}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4 pt-0">
                  <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-100 dark:border-slate-800">
                    <div>
                      <span className="text-slate-400 block">Mode</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {a.mode === 'EXCLUSIVE' ? t.modeExclusive : t.modeCapacity}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">
                        {a.mode === 'EXCLUSIVE' ? t.maxPeopleAllowed : t.totalCapacity}
                      </span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {a.mode === 'EXCLUSIVE' ? `${a.max_guests || 10} Guests` : `${a.capacity_total} People`}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Slot Duration</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{a.slot_minutes} mins</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Fee</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {a.fee_mode === 'NONE'
                          ? t.feeFree
                          : `${formatPaise(Number(a.fee_paise || 0))} / ${a.fee_mode.toLowerCase()}`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      data-testid={`edit-amenity-${a.id}`}
                      onClick={() => openEditModal(a)}
                      className="flex-1 flex items-center justify-center gap-1 px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold rounded-lg transition"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      Edit Details
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedForBlackout(a);
                        setShowBlackoutModal(true);
                      }}
                      className="flex items-center justify-center gap-1 px-3 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold rounded-lg transition"
                      title="Add Maintenance Blackout"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Maintenance
                    </button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Shared Modal: Create / Edit Amenity */}
        <ModalShell
          isOpen={showModal}
          onClose={() => setShowModal(false)}
          title={editingAmenity ? t.editTitle : t.createTitle}
          subtitle={t.subtitle}
          icon={<Settings className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />}
          hasUnsavedChanges={isDirty}
          discardConfirmMessage={dict.modal?.discardConfirm || 'You have unsaved changes. Are you sure you want to discard them?'}
          isSaving={saving}
          saveLabel={editingAmenity ? (dict.modal?.save || 'Save Changes') : (t.createTitle || 'Create Amenity')}
          cancelLabel={dict.modal?.cancel || 'Cancel'}
          savingLabel={dict.modal?.saving || 'Saving...'}
          validationSummary={validationSummary}
          onSave={handleSaveAmenity}
          maxWidth="min(960px, 100%)"
        >
          <form onSubmit={handleSaveAmenity} className="space-y-6">
            {/* SECTION 1: Basic Details */}
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <FileText className="w-4 h-4 text-indigo-600" />
                  {t.sectionBasic}
                </h3>
                {/* Language Switch Tabs with Completion Dots */}
                <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl flex gap-1">
                  {(['en', 'hi'] as const).map((lang) => {
                    const isFilled =
                      lang === 'en'
                        ? (formData.name_en?.trim().length || 0) >= 2
                        : (formData.name_hi?.trim().length || 0) >= 2;
                    return (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setLangTab(lang)}
                        className={`flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg transition ${
                          langTab === lang
                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full transition-colors ${
                            isFilled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                          title={isFilled ? 'Completed' : 'Incomplete'}
                        />
                        <span>{lang === 'en' ? t.tabEnglish : t.tabHindi}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Multilingual Name */}
              <div>
                <label
                  htmlFor={`field-name_${langTab}`}
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t.facilityName} ({langTab.toUpperCase()}) <span className="text-rose-500">*</span>
                </label>
                <input
                  id={`field-name_${langTab}`}
                  type="text"
                  value={formData[`name_${langTab}` as 'name_en' | 'name_hi'] || ''}
                  onChange={(e) => updateField(`name_${langTab}`, e.target.value)}
                  placeholder={langTab === 'en' ? 'e.g. Clubhouse Banquet Hall' : 'उदा. क्लबहाउस बैंक्वेट हॉल'}
                  className={`w-full px-3 py-2 border rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition ${
                    fieldErrors[`name_${langTab}`]
                      ? 'border-rose-400 ring-1 ring-rose-400'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
                {fieldErrors[`name_${langTab}`] && (
                  <p className="text-xs text-rose-600 mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {fieldErrors[`name_${langTab}`]}
                  </p>
                )}
              </div>

              {/* Multilingual Description */}
              <div>
                <label
                  htmlFor={`field-description_${langTab}`}
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t.facilityDescription} ({langTab.toUpperCase()})
                </label>
                <textarea
                  id={`field-description_${langTab}`}
                  rows={2}
                  value={formData[`description_${langTab}` as 'description_en' | 'description_hi'] || ''}
                  onChange={(e) => updateField(`description_${langTab}`, e.target.value)}
                  placeholder={
                    langTab === 'en'
                      ? 'Brief description of the facility and its perks...'
                      : 'सुविधा और उसके लाभों का संक्षिप्त विवरण...'
                  }
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                />
              </div>

              {/* Multilingual Rules */}
              <div>
                <label
                  htmlFor={`field-rules_text_${langTab}`}
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  {t.rulesGuidelines} ({langTab.toUpperCase()})
                </label>
                <textarea
                  id={`field-rules_text_${langTab}`}
                  rows={2}
                  value={formData[`rules_text_${langTab}` as 'rules_text_en' | 'rules_text_hi'] || ''}
                  onChange={(e) => updateField(`rules_text_${langTab}`, e.target.value)}
                  placeholder={
                    langTab === 'en'
                      ? 'Operating rules, attire requirements, cancellation policies...'
                      : 'संचालन नियम, पोशाक आवश्यकताएं, रद्दीकरण नीतियां...'
                  }
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                />
              </div>
            </div>

            {/* SECTION 2: Booking Rules */}
            <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600" />
                {t.sectionBooking}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Type */}
                <div>
                  <label htmlFor="field-type" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.type} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="field-type"
                    value={formData.type}
                    onChange={(e) => updateField('type', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  >
                    <option value="CLUBHOUSE">Clubhouse</option>
                    <option value="GYM">Gymnasium</option>
                    <option value="POOL">Swimming Pool</option>
                    <option value="HALL">Banquet / Community Hall</option>
                    <option value="COURT">Sports Court (Tennis/Badminton)</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                {/* Booking Mode */}
                <div>
                  <label htmlFor="field-mode" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.bookingMode} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="field-mode"
                    value={formData.mode}
                    onChange={(e) => updateField('mode', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  >
                    <option value="EXCLUSIVE">{t.modeExclusive}</option>
                    <option value="CAPACITY">{t.modeCapacity}</option>
                  </select>
                </div>

                {/* Capacity (Dynamic Label based on Mode) */}
                <div>
                  <label htmlFor="field-capacity_total" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {formData.mode === 'CAPACITY' ? t.totalCapacity : t.maxPeopleAllowed} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="field-capacity_total"
                    type="number"
                    min={1}
                    value={formData.capacity_total}
                    onChange={(e) => updateField('capacity_total', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition ${
                      fieldErrors.capacity_total
                        ? 'border-rose-400 ring-1 ring-rose-400'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                  {fieldErrors.capacity_total && (
                    <p className="text-xs text-rose-600 mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {fieldErrors.capacity_total}
                    </p>
                  )}
                </div>

                {/* Slot Length (minutes) */}
                <div>
                  <label htmlFor="field-slot_minutes" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.slotMinutes} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="field-slot_minutes"
                    value={formData.slot_minutes}
                    onChange={(e) => updateField('slot_minutes', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  >
                    <option value={15}>15 mins</option>
                    <option value={30}>30 mins</option>
                    <option value={45}>45 mins</option>
                    <option value={60}>60 mins (1 hour)</option>
                    <option value={90}>90 mins (1.5 hours)</option>
                    <option value={120}>120 mins (2 hours)</option>
                    <option value={180}>180 mins (3 hours)</option>
                    <option value={240}>240 mins (4 hours)</option>
                    <option value={480}>480 mins (8 hours)</option>
                    <option value={1440}>1440 mins (Full Day)</option>
                  </select>
                </div>

                {/* Min Slots & Max Slots */}
                <div>
                  <label htmlFor="field-min_slots" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.minSlots} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="field-min_slots"
                    type="number"
                    min={1}
                    value={formData.min_slots}
                    onChange={(e) => updateField('min_slots', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  />
                </div>

                <div>
                  <label htmlFor="field-max_slots" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.maxSlots} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="field-max_slots"
                    type="number"
                    min={1}
                    value={formData.max_slots}
                    onChange={(e) => updateField('max_slots', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition ${
                      fieldErrors.max_slots
                        ? 'border-rose-400 ring-1 ring-rose-400'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                  {fieldErrors.max_slots && (
                    <p className="text-xs text-rose-600 mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      {fieldErrors.max_slots}
                    </p>
                  )}
                </div>

                {/* Advance Days Max & Min Notice Hours */}
                <div>
                  <label htmlFor="field-advance_days_max" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.advanceDaysMax}
                  </label>
                  <input
                    id="field-advance_days_max"
                    type="number"
                    min={1}
                    value={formData.advance_days_max}
                    onChange={(e) => updateField('advance_days_max', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  />
                </div>

                <div>
                  <label htmlFor="field-min_notice_hours" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.minNoticeHours}
                  </label>
                  <input
                    id="field-min_notice_hours"
                    type="number"
                    min={0}
                    value={formData.min_notice_hours}
                    onChange={(e) => updateField('min_notice_hours', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  />
                </div>

                {/* Max bookings per week & Max guests */}
                <div>
                  <label htmlFor="field-max_bookings_per_flat_per_week" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.maxBookingsWeek}
                  </label>
                  <input
                    id="field-max_bookings_per_flat_per_week"
                    type="number"
                    min={1}
                    value={formData.max_bookings_per_flat_per_week}
                    onChange={(e) => updateField('max_bookings_per_flat_per_week', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  />
                </div>

                <div>
                  <label htmlFor="field-max_guests" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.maxGuests}
                  </label>
                  <input
                    id="field-max_guests"
                    type="number"
                    min={0}
                    value={formData.max_guests}
                    onChange={(e) => updateField('max_guests', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  />
                </div>
              </div>
            </div>

            {/* SECTION 3: Pricing and Payment */}
            <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-indigo-600" />
                {t.sectionPricing}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Fee Mode */}
                <div>
                  <label htmlFor="field-fee_mode" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.feeMode} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    id="field-fee_mode"
                    value={formData.fee_mode}
                    onChange={(e) => updateField('fee_mode', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  >
                    <option value="NONE">{t.feeFree}</option>
                    <option value="PER_SLOT">{t.feePerSlot}</option>
                    <option value="PER_BOOKING">{t.feePerBooking}</option>
                  </select>
                </div>

                {/* Fee Amount */}
                <div>
                  <label htmlFor="field-fee_rupees" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.feeAmount} {formData.fee_mode !== 'NONE' && <span className="text-rose-500">*</span>}
                  </label>
                  <input
                    id="field-fee_rupees"
                    type="number"
                    min={0}
                    disabled={formData.fee_mode === 'NONE'}
                    value={formData.fee_rupees}
                    onChange={(e) => updateField('fee_rupees', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none disabled:bg-slate-100 dark:disabled:bg-slate-800/50 disabled:opacity-50 transition"
                  />
                </div>

                {/* Security Deposit */}
                <div>
                  <label htmlFor="field-deposit_rupees" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.depositAmount}
                  </label>
                  <input
                    id="field-deposit_rupees"
                    type="number"
                    min={0}
                    value={formData.deposit_rupees}
                    onChange={(e) => updateField('deposit_rupees', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  />
                </div>

                {/* Fee Collection Mode */}
                <div>
                  <label htmlFor="field-fee_collection" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.feeCollection}
                  </label>
                  <select
                    id="field-fee_collection"
                    value={formData.fee_collection}
                    onChange={(e) => updateField('fee_collection', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  >
                    <option value="COLLECT_BEFORE_CONFIRM">{t.collectionBeforeConfirm}</option>
                    <option value="ADD_TO_NEXT_BILL">{t.collectionNextBill}</option>
                  </select>
                </div>

                {/* Hold Hours */}
                <div>
                  <label htmlFor="field-hold_hours" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.holdHours}
                  </label>
                  <input
                    id="field-hold_hours"
                    type="number"
                    min={1}
                    value={formData.hold_hours}
                    onChange={(e) => updateField('hold_hours', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  />
                </div>

                {/* Requires Approval */}
                <div className="flex items-center gap-3 pt-6">
                  <input
                    type="checkbox"
                    id="field-requires_approval"
                    checked={formData.requires_approval}
                    onChange={(e) => updateField('requires_approval', e.target.checked)}
                    className="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500"
                  />
                  <label
                    htmlFor="field-requires_approval"
                    className="text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    {t.requiresApproval}
                  </label>
                </div>
              </div>
            </div>

            {/* SECTION 4: Cancellation */}
            <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-indigo-600" />
                {t.sectionCancellation}
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="field-cancellation_free_hours" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.cancellationFreeHours}
                  </label>
                  <input
                    id="field-cancellation_free_hours"
                    type="number"
                    min={0}
                    value={formData.cancellation_free_hours}
                    onChange={(e) => updateField('cancellation_free_hours', e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition"
                  />
                </div>

                <div>
                  <label htmlFor="field-cancellation_fee_percent" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t.cancellationFeePercent}
                  </label>
                  <input
                    id="field-cancellation_fee_percent"
                    type="number"
                    min={0}
                    max={100}
                    value={formData.cancellation_fee_percent}
                    onChange={(e) => updateField('cancellation_fee_percent', e.target.value)}
                    className={`w-full px-3 py-2 border rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition ${
                      fieldErrors.cancellation_fee_percent
                        ? 'border-rose-400 ring-1 ring-rose-400'
                        : 'border-slate-300 dark:border-slate-700'
                    }`}
                  />
                </div>
              </div>
            </div>

            {/* SECTION 5: Opening Hours */}
            <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  {t.sectionHours}
                </h3>
                <span className="text-xs text-slate-400">Weekly schedule</span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50/50 dark:bg-slate-800/30">
                {weekdays.map(({ key, label }) => {
                  const dayData = formData.open_hours?.[key] || { open: '06:00', close: '22:00', enabled: true };
                  return (
                    <div
                      key={key}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900"
                    >
                      <div className="w-28 font-semibold text-xs text-slate-800 dark:text-slate-200">
                        {label}
                      </div>

                      <div className="flex items-center gap-3 flex-1 justify-end">
                        <div className="flex items-center gap-1.5">
                          <label htmlFor={`hours-open-${key}`} className="text-xs text-slate-400">
                            {t.openTime}
                          </label>
                          <input
                            id={`hours-open-${key}`}
                            type="time"
                            disabled={!dayData.enabled}
                            value={dayData.open}
                            onChange={(e) => updateWeekdayHours(key, 'open', e.target.value)}
                            className="px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-40"
                          />
                        </div>

                        <span className="text-slate-300 dark:text-slate-600">-</span>

                        <div className="flex items-center gap-1.5">
                          <label htmlFor={`hours-close-${key}`} className="text-xs text-slate-400">
                            {t.closeTime}
                          </label>
                          <input
                            id={`hours-close-${key}`}
                            type="time"
                            disabled={!dayData.enabled}
                            value={dayData.close}
                            onChange={(e) => updateWeekdayHours(key, 'close', e.target.value)}
                            className="px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 text-slate-900 dark:text-white disabled:opacity-40"
                          />
                        </div>

                        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer ml-2">
                          <input
                            type="checkbox"
                            checked={!dayData.enabled}
                            onChange={(e) => updateWeekdayHours(key, 'enabled', !e.target.checked)}
                            className="w-3.5 h-3.5 rounded text-indigo-600"
                          />
                          <span>{t.closedThisDay}</span>
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* SECTION 6: Blackout Dates */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Ban className="w-4 h-4 text-rose-600" />
                  {t.sectionBlackout}
                </h3>
                {editingAmenity && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedForBlackout(editingAmenity);
                      setShowBlackoutModal(true);
                    }}
                    className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    {t.scheduleBlackout}
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.blackoutNotice}
              </p>
              {editingAmenity?.blackouts && editingAmenity.blackouts.length > 0 && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-3 bg-slate-50 dark:bg-slate-800/40 space-y-2 text-xs">
                  {editingAmenity.blackouts.map((b: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {new Date(b.from).toLocaleDateString()} - {new Date(b.to).toLocaleDateString()}
                      </span>
                      <span className="text-slate-500 italic">{b.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* SECTION 7: Photos */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-indigo-600" />
                {t.sectionPhotos}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.photoUploadHelp}
              </p>
              <textarea
                id="field-photos_text"
                rows={2}
                value={formData.photos_text}
                onChange={(e) => updateField('photos_text', e.target.value)}
                placeholder="https://images.unsplash.com/photo-1540497077202-7c8a3999166f..."
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none transition font-mono text-xs"
              />

              {/* Photo Previews */}
              {formData.photos_text && (
                <div className="flex items-center gap-3 flex-wrap pt-2">
                  {formData.photos_text
                    .split('\n')
                    .map((url) => url.trim())
                    .filter((url) => url.startsWith('http'))
                    .map((url, i) => (
                      <div
                        key={i}
                        className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100 relative shadow-xs"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={`Preview ${i + 1}`} className="w-full h-full object-cover" />
                      </div>
                    ))}
                </div>
              )}
            </div>
          </form>
        </ModalShell>

        {/* Modal: Maintenance Blackout using ModalShell */}
        <ModalShell
          isOpen={showBlackoutModal && Boolean(selectedForBlackout)}
          onClose={() => setShowBlackoutModal(false)}
          title="Schedule Maintenance Blackout"
          subtitle={selectedForBlackout?.name_en || selectedForBlackout?.name}
          icon={<Ban className="w-5 h-5 text-rose-600" />}
          isSaving={saving}
          saveLabel="Add Blackout"
          cancelLabel="Cancel"
          savingLabel="Saving..."
          onSave={handleSaveBlackout}
          maxWidth="520px"
        >
          <form onSubmit={handleSaveBlackout} className="space-y-3">
            <div>
              <label htmlFor="blackout-from" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Start Date & Time <span className="text-rose-500">*</span>
              </label>
              <input
                id="blackout-from"
                type="datetime-local"
                required
                value={blackoutData.from}
                onChange={(e) => setBlackoutData({ ...blackoutData, from: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="blackout-to" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                End Date & Time <span className="text-rose-500">*</span>
              </label>
              <input
                id="blackout-to"
                type="datetime-local"
                required
                value={blackoutData.to}
                onChange={(e) => setBlackoutData({ ...blackoutData, to: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="blackout-reason" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Maintenance Reason <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="blackout-reason"
                rows={2}
                required
                value={blackoutData.reason}
                onChange={(e) => setBlackoutData({ ...blackoutData, reason: e.target.value })}
                placeholder="e.g. Annual pool filtration cleaning, clubhouse painting..."
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-xl text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              />
            </div>
          </form>
        </ModalShell>
      </div>
    </ShellLayout>
  );
}
