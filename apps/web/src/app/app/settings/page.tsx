'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { ShellLayout } from '@/components/ShellLayout';
import { api } from '@/lib/api-client';
import { getFullDictionary, getStoredLocale, type Locale } from '@/lib/i18n';
import {
  Bell,
  Lock,
  Info,
  CheckCircle2,
  Shield,
  KeyRound,
  ShieldCheck,
  Package,
  UserCheck,
  Flame,
  Check,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';

interface NotificationCategory {
  eventType: string;
  categoryName: string;
  description: string;
  mode: 'ACTION' | 'ALERT' | 'FYI';
  isLocked: boolean;
}

const CATEGORIES: NotificationCategory[] = [
  // FYI Categories (Muteable)
  {
    eventType: 'visitor.pass_created',
    categoryName: 'Visitor Passes & Scheduled Guests',
    description: 'Notifications when a visitor pass is generated or guest checks in.',
    mode: 'FYI',
    isLocked: false,
  },
  {
    eventType: 'delivery.arrived',
    categoryName: 'Standard Parcel Deliveries',
    description: 'Notifications when an inbound parcel arrives at the security gate.',
    mode: 'FYI',
    isLocked: false,
  },
  {
    eventType: 'staff.verified',
    categoryName: 'Staff Attendance & Verification',
    description: 'Daily entry/exit check of verified domestic staff and maids.',
    mode: 'FYI',
    isLocked: false,
  },
  {
    eventType: 'grievance.status_changed',
    categoryName: 'Complaint Status Updates',
    description: 'Informational progress updates and notes on your filed complaints.',
    mode: 'FYI',
    isLocked: false,
  },
  {
    eventType: 'billing.cash_recorded',
    categoryName: 'Billing & Payment Receipts',
    description: 'Receipts when maintenance payments or amenity fees are recorded.',
    mode: 'FYI',
    isLocked: false,
  },

  // Mandatory Categories (Locked)
  {
    eventType: 'visitor.walkin_requested',
    categoryName: 'Gate Walk-In Approvals',
    description: 'Action required when an unexpected visitor arrives at the gate.',
    mode: 'ACTION',
    isLocked: true,
  },
  {
    eventType: 'sos.tier1_medical',
    categoryName: 'Emergency SOS Alarms',
    description: 'Immediate critical life-safety alerts (medical, fire, intruder).',
    mode: 'ALERT',
    isLocked: true,
  },
  {
    eventType: 'staff.blocked',
    categoryName: 'Blocked Staff & Security Alerts',
    description: 'Immediate alerts if a blacklisted individual attempts entry.',
    mode: 'ALERT',
    isLocked: true,
  },
  {
    eventType: 'delivery.uncollected_too_long',
    categoryName: 'Overdue Uncollected Deliveries',
    description: 'Urgent reminder when packages remain at gate past allowable hours.',
    mode: 'ACTION',
    isLocked: true,
  },
  {
    eventType: 'grievance.resolved',
    categoryName: 'Grievance Resolution Confirmation',
    description: 'Action required to rate and confirm satisfactory resolution.',
    mode: 'ACTION',
    isLocked: true,
  },
];

export default function UserSettingsPage() {
  const [locale, setLocale] = useState<Locale>('en');
  const [mutedEvents, setMutedEvents] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [savingEvent, setSavingEvent] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    setLocale(getStoredLocale());
    const onLocaleChange = () => setLocale(getStoredLocale());
    window.addEventListener('grievease_locale_change', onLocaleChange);
    return () => window.removeEventListener('grievease_locale_change', onLocaleChange);
  }, []);

  const dict = getFullDictionary(locale);
  const t = (dict as any).userPreferences || {};

  const loadPreferences = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getUserNotificationPreferences();
      const muted = new Set<string>();
      (res.preferences || []).forEach((p: any) => {
        if (p.mute) muted.add(p.event_type);
      });
      setMutedEvents(muted);
    } catch (err) {
      console.error('Failed to load user notification preferences:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  const handleToggleMute = async (eventType: string, currentMuted: boolean) => {
    setSavingEvent(eventType);
    const newMute = !currentMuted;
    try {
      await api.setUserNotificationPreference({
        eventType,
        mute: newMute,
      });
      setMutedEvents((prev) => {
        const next = new Set(prev);
        if (newMute) next.add(eventType);
        else next.delete(eventType);
        return next;
      });
      setToastMsg(t.updatedSuccess || 'Preference updated successfully.');
      setTimeout(() => setToastMsg(null), 3000);
    } catch (err: any) {
      console.error('Failed to update preference:', err);
      alert(err?.message || 'ACTION and ALERT notifications cannot be muted.');
    } finally {
      setSavingEvent(null);
    }
  };

  return (
    <ShellLayout role="RESIDENT">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Header */}
        <div className="border-b border-slate-200 dark:border-slate-800 pb-5">
          <div className="flex items-center gap-2.5">
            <Bell className="w-6 h-6 text-indigo-600" />
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              {t.title || 'Notification Preferences'}
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {t.subtitle || 'Choose which FYI notifications you want to mute. Action and Alert items cannot be muted.'}
          </p>
        </div>

        {/* Quick Links to other settings */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            href="/app/settings/privacy"
            className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500 transition-all flex items-center justify-between group shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-indigo-500" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-indigo-600">
                Privacy & Directory
              </span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
          </Link>

          <Link
            href="/app/settings/security"
            className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500 transition-all flex items-center justify-between group shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-4 h-4 text-emerald-500" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-emerald-600">
                Security & Passwords
              </span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
          </Link>

          <Link
            href="/app/settings/gate"
            className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500 transition-all flex items-center justify-between group shadow-sm"
          >
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4 text-blue-500" />
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-blue-600">
                Gate & Auto-Approvals
              </span>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-0.5 transition-transform" />
          </Link>
        </div>

        {/* In-app limit notice banner */}
        <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 flex items-start gap-3 text-xs sm:text-sm text-blue-950 dark:text-blue-200 shadow-sm">
          <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-blue-950 dark:text-blue-100">
              In-App Notification Dispatch Notice
            </p>
            <p className="mt-0.5 text-blue-800 dark:text-blue-300 leading-relaxed">
              {t.inAppLimitNotice || 'Alerts are shown when people open the app; emergencies also use banners and the next person is alerted if nobody acknowledges.'}
            </p>
          </div>
        </div>

        {/* Toast confirmation */}
        {toastMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* Notification Preferences Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {CATEGORIES.map((cat) => {
              const isMuted = mutedEvents.has(cat.eventType);
              const isSaving = savingEvent === cat.eventType;

              return (
                <div
                  key={cat.eventType}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white text-sm">
                        {cat.categoryName}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                          cat.mode === 'ACTION'
                            ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                            : cat.mode === 'ALERT'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}
                      >
                        {cat.mode}
                      </span>
                      {cat.isLocked && (
                        <span
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full"
                          title={t.lockedTooltip || 'Mandatory: ACTION and ALERT items cannot be muted for safety and compliance.'}
                        >
                          <Lock className="w-3 h-3 text-slate-400" />
                          <span>Mandatory</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {cat.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-center">
                    {cat.isLocked ? (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 text-xs font-semibold cursor-not-allowed">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Always Active</span>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleToggleMute(cat.eventType, isMuted)}
                        disabled={isSaving}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all border flex items-center gap-1.5 shadow-sm ${
                          isMuted
                            ? 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 hover:bg-slate-200'
                            : 'bg-emerald-600 text-white border-transparent hover:bg-emerald-500'
                        }`}
                      >
                        {isMuted ? (
                          <span>{isSaving ? 'Updating...' : t.muted || 'Muted (Click to Unmute)'}</span>
                        ) : (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{isSaving ? 'Updating...' : t.active || 'Active'}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </ShellLayout>
  );
}
