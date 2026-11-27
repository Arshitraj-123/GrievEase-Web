'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { ShellLayout } from '@/components/ShellLayout';
import { ModalShell } from '@/components/ModalShell';
import { api } from '@/lib/api-client';
import { getFullDictionary, getStoredLocale, type Locale } from '@/lib/i18n';
import {
  ShieldAlert,
  RotateCcw,
  Eye,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  Info,
  Lock,
  Layers,
  Search,
  Check,
} from 'lucide-react';

interface RoutingRule {
  id: string;
  society_id: string;
  event_type: string;
  recipient_role?: string | null;
  governance_level?: number | null;
  mode: 'ACTION' | 'ALERT' | 'FYI' | 'SUMMARY' | 'OFF';
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface RecipientPreview {
  userId: string;
  fullName: string;
  role: string;
  governanceLevel?: number | null;
  mode: string;
  language: string;
}

export default function NotificationRoutingPage() {
  const [locale, setLocale] = useState<Locale>('en');
  const [rules, setRules] = useState<RoutingRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<string>('');

  // Step-up password state
  const [verifiedPassword, setVerifiedPassword] = useState<string>('');
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    type: 'UPDATE' | 'RESTORE';
    ruleId?: string;
    newMode?: string;
  } | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [isVerifyingPassword, setIsVerifyingPassword] = useState(false);

  // Restore defaults modal
  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  // Preview modal
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewEvent, setPreviewEvent] = useState<string>('');
  const [previewRecipients, setPreviewRecipients] = useState<RecipientPreview[]>([]);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  // Notification banners
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');

  useEffect(() => {
    setLocale(getStoredLocale());
    const onLocaleChange = () => setLocale(getStoredLocale());
    window.addEventListener('grievease_locale_change', onLocaleChange);
    return () => window.removeEventListener('grievease_locale_change', onLocaleChange);
  }, []);

  const dict = getFullDictionary(locale);
  const t = (dict as any).routingSettings || {};

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getRoutingRules();
      setRules(res.rules || []);
    } catch (err) {
      console.error('Failed to load routing rules:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => setToastMessage(null), 5000);
  };

  const executeRuleUpdate = async (ruleId: string, newMode: string, passwordToUse: string) => {
    try {
      const res = await api.updateRoutingRule(ruleId, {
        mode: newMode,
        password: passwordToUse,
      });
      if (res.rule) {
        setRules((prev) =>
          prev.map((r) => (r.id === ruleId ? { ...r, mode: res.rule.mode } : r))
        );
        showToast(
          t.saveSuccess || 'Routing rule updated and announced to Chairman and Governing Body.',
          'success'
        );
      }
    } catch (err: any) {
      console.error('Failed to update routing rule:', err);
      showToast(err?.message || 'Failed to update rule. Invalid password.', 'error');
    }
  };

  const executeRestore = async (passwordToUse: string) => {
    setIsRestoring(true);
    try {
      const res = await api.restoreDefaultRoutingRules({ password: passwordToUse });
      if (res.success) {
        await loadRules();
        setIsRestoreModalOpen(false);
        showToast(
          t.restoreSuccess || 'All notification routing rules restored to default matrix and announced to leadership.',
          'success'
        );
      }
    } catch (err: any) {
      console.error('Failed to restore defaults:', err);
      showToast(err?.message || 'Failed to restore default rules. Invalid password.', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const handleModeChange = (ruleId: string, newMode: string) => {
    if (verifiedPassword) {
      executeRuleUpdate(ruleId, newMode, verifiedPassword);
    } else {
      setPendingAction({ type: 'UPDATE', ruleId, newMode });
      setPasswordInput('');
      setPasswordError('');
      setIsPasswordModalOpen(true);
    }
  };

  const handleOpenRestore = () => {
    if (verifiedPassword) {
      setIsRestoreModalOpen(true);
    } else {
      setPendingAction({ type: 'RESTORE' });
      setPasswordInput('');
      setPasswordError('');
      setIsPasswordModalOpen(true);
    }
  };

  const handleConfirmPassword = async () => {
    if (!passwordInput.trim()) {
      setPasswordError('Please enter your password');
      return;
    }
    setIsVerifyingPassword(true);
    setPasswordError('');
    try {
      await api.verifyRoutingPassword({ password: passwordInput });
      setVerifiedPassword(passwordInput);
      setIsPasswordModalOpen(false);

      if (pendingAction?.type === 'UPDATE' && pendingAction.ruleId && pendingAction.newMode) {
        await executeRuleUpdate(pendingAction.ruleId, pendingAction.newMode, passwordInput);
      } else if (pendingAction?.type === 'RESTORE') {
        setIsRestoreModalOpen(true);
      }
      setPendingAction(null);
    } catch (err: any) {
      setPasswordError(err?.message || 'Invalid password. Step-up verification failed.');
    } finally {
      setIsVerifyingPassword(false);
    }
  };

  const handleOpenPreview = async (eventType: string) => {
    setPreviewEvent(eventType);
    setIsPreviewOpen(true);
    setIsPreviewLoading(true);
    try {
      const res = await api.previewRouting(eventType);
      setPreviewRecipients(res.recipients || []);
    } catch (err) {
      console.error('Failed to preview recipients:', err);
      setPreviewRecipients([]);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const filteredRules = rules.filter((r) => {
    const matchesSearch =
      r.event_type.toLowerCase().includes(search.toLowerCase()) ||
      (r.recipient_role && r.recipient_role.toLowerCase().includes(search.toLowerCase()));
    const matchesMode = !filterMode || r.mode === filterMode;
    return matchesSearch && matchesMode;
  });

  return (
    <ShellLayout role="ADMIN">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="w-6 h-6 text-indigo-600" />
                {t.title || 'Society Notification Routing Matrix'}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                {t.superAdminBadge || 'Super Admin Only'}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t.subtitle || 'Configure which roles and governance tiers receive ACTION, ALERT, FYI, SUMMARY or OFF for each event.'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleOpenRestore}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors flex items-center gap-1.5 shadow-sm"
            >
              <RotateCcw className="w-4 h-4 text-slate-500" />
              <span>{t.restoreDefaults || 'Restore Defaults'}</span>
            </button>
          </div>
        </div>

        {/* In-app limit notice banner */}
        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 flex items-start gap-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
          <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-blue-950 dark:text-blue-100">
              In-App Notification & Escalation Policy
            </p>
            <p className="mt-0.5 text-blue-800 dark:text-blue-300 leading-relaxed">
              {t.inAppLimitNotice || 'Alerts are shown when people open the app; emergencies also use banners and the next person is alerted if nobody acknowledges.'}
            </p>
          </div>
        </div>

        {/* Toast Alert */}
        {toastMessage && (
          <div
            className={`p-4 rounded-xl flex items-center gap-2.5 text-sm font-medium ${
              toastType === 'success'
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200 dark:bg-emerald-950 dark:text-emerald-200'
                : 'bg-rose-50 text-rose-900 border border-rose-200 dark:bg-rose-950 dark:text-rose-200'
            }`}
          >
            {toastType === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex items-center gap-2 flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by event or role..."
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-medium">Filter Mode:</span>
            <select
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="">All Modes</option>
              <option value="ACTION">Action</option>
              <option value="ALERT">Alert</option>
              <option value="FYI">FYI</option>
              <option value="SUMMARY">Summary</option>
              <option value="OFF">Off</option>
            </select>
          </div>
        </div>

        {/* Routing Table */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">{t.colEvent || 'Event Type'}</th>
                  <th className="py-3.5 px-4">{t.colTarget || 'Target Role / Level'}</th>
                  <th className="py-3.5 px-4">{t.colMode || 'Routing Mode'}</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loading ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400">
                      Loading routing rules...
                    </td>
                  </tr>
                ) : filteredRules.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400">
                      No routing rules found.
                    </td>
                  </tr>
                ) : (
                  filteredRules.map((rule) => (
                    <tr key={rule.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-slate-200">
                        {rule.event_type}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {rule.governance_level !== null && rule.governance_level !== undefined ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 font-semibold border border-indigo-200 dark:border-indigo-800">
                            Governance Tier {rule.governance_level}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 font-semibold">
                            {rule.recipient_role}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={rule.mode}
                          onChange={(e) => handleModeChange(rule.id, e.target.value)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                            rule.mode === 'ACTION'
                              ? 'bg-purple-50 border-purple-300 text-purple-900 dark:bg-purple-950 dark:border-purple-800 dark:text-purple-200'
                              : rule.mode === 'ALERT'
                              ? 'bg-rose-50 border-rose-300 text-rose-900 dark:bg-rose-950 dark:border-rose-800 dark:text-rose-200'
                              : rule.mode === 'FYI'
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900 dark:bg-emerald-950 dark:border-emerald-800 dark:text-emerald-200'
                              : rule.mode === 'SUMMARY'
                              ? 'bg-blue-50 border-blue-300 text-blue-900 dark:bg-blue-950 dark:border-blue-800 dark:text-blue-200'
                              : 'bg-slate-100 border-slate-300 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <option value="ACTION">{t.actionOption || 'Action'}</option>
                          <option value="ALERT">{t.alertOption || 'Alert'}</option>
                          <option value="FYI">{t.fyiOption || 'FYI'}</option>
                          <option value="SUMMARY">{t.summaryOption || 'Summary'}</option>
                          <option value="OFF">{t.offOption || 'Off'}</option>
                        </select>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => handleOpenPreview(rule.event_type)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-indigo-600 dark:text-indigo-400 font-medium inline-flex items-center gap-1 transition-colors"
                          title="Preview who receives this"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t.previewButton || 'Preview'}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* STEP-UP PASSWORD MODAL */}
        <ModalShell
          isOpen={isPasswordModalOpen}
          onClose={() => {
            setIsPasswordModalOpen(false);
            setPendingAction(null);
          }}
          title={t.passwordPromptTitle || 'Re-enter Super Admin Password'}
          subtitle={t.passwordPromptDesc || 'Modifying society notification routing requires password confirmation for audit and tamper prevention.'}
          icon={<Lock className="w-5 h-5 text-indigo-600" />}
          onSave={handleConfirmPassword}
          saveLabel="Confirm & Continue"
          isSaving={isVerifyingPassword}
          savingLabel="Verifying..."
          maxWidth="min(480px, 100%)"
        >
          <div className="space-y-4 py-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Super Admin Password
              </label>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={t.passwordPlaceholder || 'Enter password to confirm'}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                autoFocus
              />
              {passwordError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium mt-1.5 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {passwordError}
                </p>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              This action will be cryptographically recorded in the append-only audit log and dispatched to the Chairman and Governing Body.
            </p>
          </div>
        </ModalShell>

        {/* RESTORE DEFAULTS CONFIRMATION MODAL */}
        <ModalShell
          isOpen={isRestoreModalOpen}
          onClose={() => setIsRestoreModalOpen(false)}
          title={t.restoreConfirmTitle || 'Restore Default Routing Matrix?'}
          subtitle={t.restoreConfirmDesc || 'This will reset all event routing rules to system defaults. Chairman and Governing Body will be notified.'}
          icon={<RotateCcw className="w-5 h-5 text-amber-600" />}
          onSave={() => executeRestore(verifiedPassword)}
          saveLabel="Restore System Defaults"
          isSaving={isRestoring}
          savingLabel="Restoring..."
          maxWidth="min(520px, 100%)"
        >
          <div className="space-y-3 py-2 text-sm text-slate-600 dark:text-slate-300">
            <p>
              Are you sure you want to reset all notification rules for this society to the official baseline routing matrix?
            </p>
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200">
              An immutable audit log will be appended and notification alerts will be dispatched to the society Chairman and Governing Body.
            </div>
          </div>
        </ModalShell>

        {/* PREVIEW RECIPIENTS MODAL */}
        <ModalShell
          isOpen={isPreviewOpen}
          onClose={() => setIsPreviewOpen(false)}
          title={(t.previewTitle || 'Recipient Preview: {event}').replace('{event}', previewEvent)}
          subtitle={t.previewSubtitle || 'Who would be notified for this event right now'}
          icon={<Eye className="w-5 h-5 text-indigo-600" />}
          maxWidth="min(600px, 100%)"
        >
          <div className="py-2 space-y-3">
            {isPreviewLoading ? (
              <div className="p-8 text-center text-slate-400">
                Resolving recipients across governance tiers and leave status...
              </div>
            ) : previewRecipients.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                {t.noRecipientsPreview || 'No active recipients resolved for this event.'}
              </div>
            ) : (
              <div className="space-y-2">
                {previewRecipients.map((rec, i) => (
                  <div
                    key={`${rec.userId}_${i}`}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {rec.fullName}
                      </div>
                      <div className="text-slate-500">
                        Role: {rec.role}{' '}
                        {rec.governanceLevel !== null && rec.governanceLevel !== undefined && (
                          <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                            (Tier {rec.governanceLevel})
                          </span>
                        )}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                        rec.mode === 'ACTION'
                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                          : rec.mode === 'ALERT'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                      }`}
                    >
                      {rec.mode}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </ModalShell>
      </div>
    </ShellLayout>
  );
}
