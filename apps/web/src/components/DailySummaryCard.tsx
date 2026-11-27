'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api-client';
import { getFullDictionary, getStoredLocale, type Locale } from '@/lib/i18n';
import { formatPaise } from '@grievease/contracts';
import {
  FileText,
  Printer,
  AlertTriangle,
  Flame,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Package,
  CreditCard,
  Layers,
  ArrowRight,
  TrendingUp,
} from 'lucide-react';

interface DailySummaryData {
  date: string;
  newComplaints: number;
  escalations: number;
  overdue: number;
  sosAlerts: number;
  blockedAttempts: number;
  uncollectedDeliveries: number;
  billsCollectedPaise: number;
  exceptions: Array<{
    id: string;
    type: string;
    module: string;
    severity: string;
    payload: any;
    occurred_at: string;
  }>;
}

export function DailySummaryCard() {
  const [locale, setLocale] = useState<Locale>('en');
  const [data, setData] = useState<DailySummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLocale(getStoredLocale());
    const onLocaleChange = () => setLocale(getStoredLocale());
    window.addEventListener('grievease_locale_change', onLocaleChange);
    return () => window.removeEventListener('grievease_locale_change', onLocaleChange);
  }, []);

  const dict = getFullDictionary(locale);
  const t = (dict as any).dailySummary || {};

  useEffect(() => {
    api.getDailySummary()
      .then((res) => {
        setData(res);
      })
      .catch((err) => {
        console.error('Failed to load daily summary:', err);
      })
      .finally(() => setLoading(false));
  }, []);

  const handlePrint = () => {
    window.print();
  };

  const formattedDate = data?.date
    ? new Date(data.date).toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '';

  return (
    <div className="daily-summary-card p-6 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
      {/* Header with Print action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600">
              <TrendingUp className="w-5 h-5" />
            </span>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {t.title || 'Daily Society Summary'}
            </h2>
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-medium">
              {formattedDate}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {t.subtitle || "Today's key activity counts, exceptions, and collections across modules."}
          </p>
        </div>

        <div className="flex items-center gap-2.5 print:hidden">
          <Link
            href="/admin/activity"
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline inline-flex items-center gap-1"
          >
            <span>Live Activity Feed</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <button
            onClick={handlePrint}
            className="px-3.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-all flex items-center gap-1.5 shadow-sm"
          >
            <Printer className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            <span>{t.printSummary || 'Print Summary (PDF)'}</span>
          </button>
        </div>
      </div>

      {/* 7 Core Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        {/* 1. New Complaints */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-semibold uppercase">{t.newComplaints || 'New Complaints'}</span>
            <FileText className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {loading ? '-' : data?.newComplaints ?? 0}
          </div>
        </div>

        {/* 2. Escalations */}
        <div className="p-3.5 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40">
          <div className="flex items-center justify-between text-amber-700 dark:text-amber-400 mb-1">
            <span className="text-[11px] font-semibold uppercase">{t.escalations || 'Escalations'}</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-amber-900 dark:text-amber-200">
            {loading ? '-' : data?.escalations ?? 0}
          </div>
        </div>

        {/* 3. Overdue */}
        <div className="p-3.5 rounded-2xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/40">
          <div className="flex items-center justify-between text-rose-700 dark:text-rose-400 mb-1">
            <span className="text-[11px] font-semibold uppercase">{t.overdue || 'Overdue'}</span>
            <Clock className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-rose-900 dark:text-rose-200">
            {loading ? '-' : data?.overdue ?? 0}
          </div>
        </div>

        {/* 4. SOS Alerts */}
        <div className="p-3.5 rounded-2xl bg-red-50/60 dark:bg-red-950/30 border border-red-200/60 dark:border-red-900/40">
          <div className="flex items-center justify-between text-red-700 dark:text-red-400 mb-1">
            <span className="text-[11px] font-semibold uppercase">{t.sosAlerts || 'SOS'}</span>
            <Flame className="w-4 h-4 text-red-600 animate-pulse" />
          </div>
          <div className="text-2xl font-extrabold text-red-900 dark:text-red-200">
            {loading ? '-' : data?.sosAlerts ?? 0}
          </div>
        </div>

        {/* 5. Blocked Attempts */}
        <div className="p-3.5 rounded-2xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200/60 dark:border-purple-900/40">
          <div className="flex items-center justify-between text-purple-700 dark:text-purple-400 mb-1">
            <span className="text-[11px] font-semibold uppercase">{t.blockedAttempts || 'Blocked'}</span>
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-purple-900 dark:text-purple-200">
            {loading ? '-' : data?.blockedAttempts ?? 0}
          </div>
        </div>

        {/* 6. Uncollected Deliveries */}
        <div className="p-3.5 rounded-2xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/60 dark:border-blue-900/40">
          <div className="flex items-center justify-between text-blue-700 dark:text-blue-400 mb-1">
            <span className="text-[11px] font-semibold uppercase">{t.uncollectedDeliveries || 'Deliveries'}</span>
            <Package className="w-4 h-4" />
          </div>
          <div className="text-2xl font-extrabold text-blue-900 dark:text-blue-200">
            {loading ? '-' : data?.uncollectedDeliveries ?? 0}
          </div>
        </div>

        {/* 7. Bills Collected */}
        <div className="p-3.5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40">
          <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400 mb-1">
            <span className="text-[11px] font-semibold uppercase">{t.billsCollected || 'Collected'}</span>
            <CreditCard className="w-4 h-4" />
          </div>
          <div className="text-lg font-extrabold text-emerald-900 dark:text-emerald-200 truncate" title={formatPaise(data?.billsCollectedPaise || 0)}>
            {loading ? '-' : formatPaise(data?.billsCollectedPaise || 0)}
          </div>
        </div>
      </div>

      {/* Exceptions Section */}
      <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 text-amber-500" />
          <span>{t.exceptionsTitle || "Today's Notable Exceptions"}</span>
        </h3>

        {!data?.exceptions || data.exceptions.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 text-xs text-slate-500 text-center">
            {t.noExceptions || 'No critical exceptions recorded today.'}
          </div>
        ) : (
          <div className="space-y-2">
            {data.exceptions.slice(0, 5).map((exc) => (
              <div
                key={exc.id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      exc.severity === 'CRITICAL'
                        ? 'bg-rose-600 text-white'
                        : 'bg-amber-500 text-white'
                    }`}
                  >
                    {exc.severity}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {exc.type}
                  </span>
                  <span className="text-slate-500 hidden sm:inline">
                    ({exc.module})
                  </span>
                </div>
                <span className="text-slate-400 text-[11px]">
                  {new Date(exc.occurred_at).toLocaleTimeString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Print-specific layout styles */}
      <style jsx global>{`
        @media print {
          body * {
            visibility: hidden;
          }
          .daily-summary-card,
          .daily-summary-card * {
            visibility: visible;
          }
          .daily-summary-card {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
            border: none !important;
            box-shadow: none !important;
            background: white !important;
            color: black !important;
          }
        }
      `}</style>
    </div>
  );
}
