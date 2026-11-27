'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ShellLayout } from '@/components/ShellLayout';
import { api } from '@/lib/api-client';
import { getFullDictionary, getStoredLocale, type Locale } from '@/lib/i18n';
import { io, Socket } from 'socket.io-client';
import {
  Bell,
  ShieldAlert,
  CheckCircle2,
  Clock,
  Filter,
  Eye,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Package,
  UserCheck,
  Flame,
  CreditCard,
  Wrench,
  MessageSquare,
  Shield,
  Layers,
  Check,
} from 'lucide-react';

interface SeenByUser {
  userId: string;
  fullName: string;
  role: string;
  seenAt: string;
}

interface FeedItem {
  id: string;
  society_id: string;
  event_id: string;
  recipient_user_id: string;
  level: 'INFO' | 'ATTENTION' | 'CRITICAL';
  mode: 'ACTION' | 'ALERT' | 'FYI' | 'SUMMARY' | 'OFF';
  title: string;
  message: string;
  payload: Record<string, any>;
  read_at?: string | null;
  acknowledged_at?: string | null;
  acknowledged_by?: string | null;
  acknowledged_by_name?: string | null;
  created_at: string;
  seen_by?: SeenByUser[];
}

export default function AdminActivityPage() {
  const [locale, setLocale] = useState<Locale>('en');
  const [tab, setTab] = useState<'needs_attention' | 'alerts' | 'all'>('needs_attention');
  const [selectedModule, setSelectedModule] = useState<string>('');
  const [selectedSeverity, setSelectedSeverity] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [limit] = useState<number>(20);

  const [items, setItems] = useState<FeedItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [unacknowledgedCount, setUnacknowledgedCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [acknowledgingIds, setAcknowledgingIds] = useState<Set<string>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [isSocketConnected, setIsSocketConnected] = useState<boolean>(false);

  useEffect(() => {
    setLocale(getStoredLocale());
    const onLocaleChange = () => setLocale(getStoredLocale());
    window.addEventListener('grievease_locale_change', onLocaleChange);
    return () => window.removeEventListener('grievease_locale_change', onLocaleChange);
  }, []);

  const dict = getFullDictionary(locale);
  const t = (dict as any).activity || {};

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getActivityFeed({
        tab,
        module: selectedModule || undefined,
        severity: selectedSeverity || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
        limit,
      });
      setItems(res.items || []);
      setTotal(res.total || 0);
      setUnreadCount(res.unreadCount || 0);
      setUnacknowledgedCount(res.unacknowledgedCount || 0);
    } catch (err) {
      console.error('Failed to load activity feed:', err);
    } finally {
      setLoading(false);
    }
  }, [tab, selectedModule, selectedSeverity, dateFrom, dateTo, page, limit]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  // Real-time socket listener
  useEffect(() => {
    const socketUrl = process.env.NEXT_PUBLIC_API_BASE_URL
      ? process.env.NEXT_PUBLIC_API_BASE_URL.replace(/\/api\/v1\/?$/, '')
      : 'http://localhost:4000';

    let socket: Socket | null = null;
    try {
      socket = io(`${socketUrl}/notifications`, {
        transports: ['websocket', 'polling'],
        withCredentials: true,
      });

      socket.on('connect', () => {
        setIsSocketConnected(true);
      });

      socket.on('disconnect', () => {
        setIsSocketConnected(false);
      });

      socket.on('notification.new', () => {
        loadFeed();
      });

      socket.on('notification', () => {
        loadFeed();
      });

      socket.on('feed.item_acknowledged', (ackData: {
        feedItemId: string;
        eventId: string;
        acknowledgedBy: string;
        acknowledgedByName: string;
        acknowledgedAt: string;
      }) => {
        setItems((prevItems) =>
          prevItems.map((item) => {
            if (item.id === ackData.feedItemId || item.event_id === ackData.eventId) {
              return {
                ...item,
                acknowledged_at: ackData.acknowledgedAt,
                acknowledged_by: ackData.acknowledgedBy,
                acknowledged_by_name: ackData.acknowledgedByName,
              };
            }
            return item;
          })
        );
        setUnacknowledgedCount((prev) => Math.max(0, prev - 1));
      });
    } catch (err) {
      console.warn('Socket connection error in activity feed:', err);
    }

    return () => {
      if (socket) socket.disconnect();
    };
  }, [loadFeed]);

  const handleAcknowledge = async (item: FeedItem) => {
    setAcknowledgingIds((prev) => new Set(prev).add(item.id));
    try {
      const res = await api.acknowledgeFeedItem(item.id);
      if (res.success && res.item) {
        setItems((prevItems) =>
          prevItems.map((it) =>
            it.id === item.id || it.event_id === item.event_id
              ? {
                  ...it,
                  acknowledged_at: res.item.acknowledged_at,
                  acknowledged_by: res.item.acknowledged_by,
                  acknowledged_by_name: res.item.acknowledged_by_name || 'Admin',
                }
              : it
          )
        );
        setUnacknowledgedCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err) {
      console.error('Failed to acknowledge feed item:', err);
    } finally {
      setAcknowledgingIds((prev) => {
        const next = new Set(prev);
        next.delete(item.id);
        return next;
      });
    }
  };

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  };

  // Group repeated events (e.g. 3+ deliveries or 3+ visitor items on same day)
  const groupedFeed = useMemo(() => {
    const groups: Array<{
      isGroup: boolean;
      groupId: string;
      module: string;
      dateKey: string;
      items: FeedItem[];
      leadItem: FeedItem;
    }> = [];

    // Map by module + dateKey
    const map = new Map<string, FeedItem[]>();

    items.forEach((item) => {
      const mod = item.payload?.module || (item.title.includes('delivery') ? 'DELIVERY' : 'GENERAL');
      const dateKey = new Date(item.created_at).toISOString().slice(0, 10);
      const key = `${mod}_${dateKey}`;

      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(item);
    });

    const processedKeys = new Set<string>();

    items.forEach((item) => {
      const mod = item.payload?.module || (item.title.includes('delivery') ? 'DELIVERY' : 'GENERAL');
      const dateKey = new Date(item.created_at).toISOString().slice(0, 10);
      const key = `${mod}_${dateKey}`;

      if (processedKeys.has(key)) return;

      const cluster = map.get(key) || [];
      if (cluster.length >= 3) {
        processedKeys.add(key);
        groups.push({
          isGroup: true,
          groupId: key,
          module: mod,
          dateKey,
          items: cluster,
          leadItem: cluster[0],
        });
      } else {
        groups.push({
          isGroup: false,
          groupId: item.id,
          module: mod,
          dateKey,
          items: [item],
          leadItem: item,
        });
      }
    });

    return groups;
  }, [items]);

  const totalPages = Math.ceil(total / limit) || 1;

  const getModuleIcon = (mod: string) => {
    switch (mod.toUpperCase()) {
      case 'DELIVERY':
        return <Package className="w-5 h-5 text-indigo-500" />;
      case 'STAFF':
      case 'VISITOR':
        return <UserCheck className="w-5 h-5 text-emerald-500" />;
      case 'SOS':
        return <Flame className="w-5 h-5 text-rose-500" />;
      case 'BILLING':
        return <CreditCard className="w-5 h-5 text-blue-500" />;
      case 'VENDOR':
        return <Wrench className="w-5 h-5 text-amber-500" />;
      case 'SUPPORT':
      case 'CMS':
        return <MessageSquare className="w-5 h-5 text-purple-500" />;
      default:
        return <Shield className="w-5 h-5 text-slate-500" />;
    }
  };

  return (
    <ShellLayout role="ADMIN">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Bell className="w-6 h-6 text-indigo-600" />
                {t.title || 'Society Activity Feed'}
              </h1>
              {unacknowledgedCount > 0 && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500 text-white animate-pulse">
                  {unacknowledgedCount} {t.tabAlerts || 'Alerts'}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {t.subtitle || 'Real-time operational stream, alerts, and governance events scoped to your role.'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300">
              <span
                className={`w-2 h-2 rounded-full ${
                  isSocketConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              {isSocketConnected ? t.liveUpdates || 'Live Updates Active' : 'Connecting...'}
            </div>
            <button
              onClick={loadFeed}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              title={t.refresh || 'Refresh'}
            >
              <RefreshCw className={`w-4 h-4 text-slate-600 dark:text-slate-300 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800">
          <button
            onClick={() => {
              setTab('needs_attention');
              setPage(1);
            }}
            className={`pb-3 px-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              tab === 'needs_attention'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <ShieldAlert className="w-4 h-4" />
            {t.tabNeedsAttention || 'Needs attention'}
          </button>
          <button
            onClick={() => {
              setTab('alerts');
              setPage(1);
            }}
            className={`pb-3 px-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              tab === 'alerts'
                ? 'border-rose-600 text-rose-600 dark:text-rose-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            {t.tabAlerts || 'Alerts'}
            {unacknowledgedCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-xs bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300">
                {unacknowledgedCount}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              setTab('all');
              setPage(1);
            }}
            className={`pb-3 px-3 text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 ${
              tab === 'all'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            {t.tabAll || 'All'}
          </button>
        </div>

        {/* Filter Controls Toolbar */}
        <div className="bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3 text-sm">
          <div className="flex items-center gap-2 text-slate-500">
            <Filter className="w-4 h-4" />
            <span className="font-medium text-slate-700 dark:text-slate-300">Filters:</span>
          </div>

          <select
            value={selectedModule}
            onChange={(e) => {
              setSelectedModule(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="">{t.allModules || 'All Modules'}</option>
            <option value="GRIEVANCE">Grievance</option>
            <option value="VISITOR">Visitor & Walk-in</option>
            <option value="DELIVERY">Delivery</option>
            <option value="STAFF">Domestic Staff</option>
            <option value="AMENITY">Amenity</option>
            <option value="BILLING">Billing & Accounts</option>
            <option value="SOS">SOS Emergency</option>
            <option value="GUARD">Guard Incident</option>
            <option value="VENDOR">Vendor Tasks</option>
            <option value="SECURITY">Security / Super Admin</option>
          </select>

          <select
            value={selectedSeverity}
            onChange={(e) => {
              setSelectedSeverity(e.target.value);
              setPage(1);
            }}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200"
          >
            <option value="">{t.allSeverities || 'All Severities'}</option>
            <option value="CRITICAL">Critical</option>
            <option value="ATTENTION">Attention</option>
            <option value="INFO">Info</option>
          </select>

          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-200"
              aria-label={t.filterDateFrom || 'From Date'}
            />
            <span className="text-slate-400">-</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs text-slate-800 dark:text-slate-200"
              aria-label={t.filterDateTo || 'To Date'}
            />
          </div>

          {(selectedModule || selectedSeverity || dateFrom || dateTo) && (
            <button
              onClick={() => {
                setSelectedModule('');
                setSelectedSeverity('');
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
              className="text-xs text-indigo-600 hover:underline dark:text-indigo-400 font-medium ml-auto"
            >
              Clear filters
            </button>
          )}
        </div>

        {/* Activity Items List */}
        <div className="space-y-3">
          {loading && items.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              <RefreshCw className="w-8 h-8 mx-auto animate-spin mb-3 text-indigo-600" />
              <p>Loading activity stream...</p>
            </div>
          ) : groupedFeed.length === 0 ? (
            <div className="p-12 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500 mb-2 opacity-70" />
              <p className="font-medium">{t.noActivity || 'No activity found matching the selected filters.'}</p>
            </div>
          ) : (
            groupedFeed.map((group) => {
              if (group.isGroup) {
                const isExpanded = expandedGroups.has(group.groupId);
                return (
                  <div
                    key={group.groupId}
                    className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm transition-all"
                  >
                    <div
                      onClick={() => toggleGroup(group.groupId)}
                      className="p-4 flex items-center justify-between cursor-pointer bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      role="button"
                      aria-expanded={isExpanded}
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/40">
                          {getModuleIcon(group.module)}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                            <span>
                              {(t.groupedHeader || '{count} {module} events today')
                                .replace('{count}', String(group.items.length))
                                .replace('{module}', group.module.toLowerCase())}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300">
                              {group.items.length}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {new Date(group.dateKey).toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
                              weekday: 'short',
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                        <span>{isExpanded ? t.collapseGroup || 'Hide' : t.expandGroup || 'Show items'}</span>
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-4 space-y-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                        {group.items.map((subItem) => (
                          <ActivityCard
                            key={subItem.id}
                            item={subItem}
                            onAcknowledge={handleAcknowledge}
                            isAcknowledging={acknowledgingIds.has(subItem.id)}
                            locale={locale}
                            t={t}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <ActivityCard
                  key={group.leadItem.id}
                  item={group.leadItem}
                  onAcknowledge={handleAcknowledge}
                  isAcknowledging={acknowledgingIds.has(group.leadItem.id)}
                  locale={locale}
                  t={t}
                />
              );
            })
          )}
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-4 text-sm text-slate-600 dark:text-slate-400">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-50 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t.prevPage || 'Previous'}
            </button>

            <span>
              {(t.pageIndicator || 'Page {page} of {pages}')
                .replace('{page}', String(page))
                .replace('{pages}', String(totalPages))}
            </span>

            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-50 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t.nextPage || 'Next'}
            </button>
          </div>
        )}
      </div>
    </ShellLayout>
  );
}

function ActivityCard({
  item,
  onAcknowledge,
  isAcknowledging,
  locale,
  t,
}: {
  item: FeedItem;
  onAcknowledge: (item: FeedItem) => void;
  isAcknowledging: boolean;
  locale: Locale;
  t: any;
}) {
  const isAlert = item.mode === 'ALERT';
  const isAction = item.mode === 'ACTION';
  const isCritical = item.level === 'CRITICAL';
  const isUnread = !item.read_at;
  const isAcked = Boolean(item.acknowledged_at);

  return (
    <div
      className={`border rounded-xl p-4 transition-all shadow-sm ${
        isCritical
          ? 'border-rose-300 bg-rose-50/40 dark:border-rose-900/60 dark:bg-rose-950/20'
          : isAlert
          ? 'border-amber-300 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20'
          : isAction
          ? 'border-purple-300 bg-purple-50/30 dark:border-purple-900/60 dark:bg-purple-950/20'
          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1.5 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* Level Badge */}
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                item.level === 'CRITICAL'
                  ? 'bg-rose-600 text-white'
                  : item.level === 'ATTENTION'
                  ? 'bg-amber-500 text-white'
                  : 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200'
              }`}
            >
              {item.level}
            </span>

            {/* Mode Badge */}
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                item.mode === 'ACTION'
                  ? 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300'
                  : item.mode === 'ALERT'
                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
              }`}
            >
              {item.mode}
            </span>

            {isUnread && (
              <span className="w-2 h-2 rounded-full bg-blue-500" title={t.unreadBadge || 'Unread'} />
            )}

            <span className="text-xs text-slate-400 dark:text-slate-500 flex items-center gap-1 ml-auto sm:ml-0">
              <Clock className="w-3.5 h-3.5" />
              {new Date(item.created_at).toLocaleString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </span>
          </div>

          <h3 className="text-base font-semibold text-slate-900 dark:text-white leading-snug">
            {item.title}
          </h3>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
            {item.message}
          </p>

          {/* CRITICAL: Seen by list */}
          {isCritical && item.seen_by && item.seen_by.length > 0 && (
            <div className="mt-2.5 pt-2 border-t border-rose-200/60 dark:border-rose-900/40">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mb-1.5">
                <Eye className="w-3.5 h-3.5 text-slate-400" />
                {t.seenBy || 'Seen by'}:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {item.seen_by.map((seen) => (
                  <span
                    key={seen.userId}
                    className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                  >
                    <span className="font-medium">{seen.fullName}</span>
                    <span className="text-[10px] text-slate-400">({seen.role})</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Action / Acknowledge Button */}
        {isAlert && (
          <div className="flex-shrink-0 sm:self-center">
            {isAcked ? (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {(t.acknowledgedBy || 'Acknowledged by {name}').replace(
                    '{name}',
                    item.acknowledged_by_name || 'Admin'
                  )}
                </span>
              </div>
            ) : (
              <button
                onClick={() => onAcknowledge(item)}
                disabled={isAcknowledging}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium text-xs shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{isAcknowledging ? 'Saving...' : t.acknowledge || 'Acknowledge'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
