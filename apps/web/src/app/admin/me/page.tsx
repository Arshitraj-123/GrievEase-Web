'use client';

import React, { useState, useEffect } from 'react';
import { ShellLayout } from '@/components/ShellLayout';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Button, Badge } from '@grievease/ui';
import { ShieldCheck, Laptop, Trash2, History, LogOut } from 'lucide-react';
import { api } from '@/lib/api-client';

export default function AdminProfilePage() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [sessionsData, historyData] = await Promise.all([
        api.getMySessions().catch(() => []),
        api.getLoginHistory().catch(() => []),
      ]);
      setSessions(sessionsData || []);
      setLoginHistory(historyData || []);
    } catch {} finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await api.revokeMySession(sessionId);
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to revoke session');
    }
  };

  const handleRevokeOthers = async () => {
    try {
      await api.revokeOtherSessions();
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to revoke other sessions');
    }
  };

  const handleRevokeAll = async () => {
    if (confirm('Log out across all devices and active sessions? You will need to sign in again.')) {
      try {
        await api.revokeAllSessions();
        window.location.href = '/login';
      } catch (err: any) {
        alert(err.message || 'Failed to revoke all sessions');
      }
    }
  };

  return (
    <ShellLayout role="ADMIN" userRoleTitle="Super Administrator">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">Admin Security & Sessions</h1>
          <p className="text-xs text-slate-500 mt-1">
            Monitor active concurrent devices and authentication audit trail. (30-minute inactivity timeout)
          </p>
        </div>

        {/* Security Controls Card */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-teal-600" />
                <CardTitle className="text-base">Administrative Safeguards</CardTitle>
              </div>
              <Badge variant="success">Compensating Controls Active</Badge>
            </div>
            <CardDescription>
              14+ char password policy, 30m inactivity timeout, step-up password re-entry, dual-approval reveal, and audit logging.
            </CardDescription>
          </CardHeader>
        </Card>

        {/* Active Sessions Card */}
        <Card className="space-y-4 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-white">Active Device Sessions</h3>
              <p className="text-xs text-slate-500">
                Administrative sessions terminate after 30 minutes of inactivity.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {sessions.length > 1 && (
                <Button variant="outline" size="sm" onClick={handleRevokeOthers}>
                  Sign Out Other Devices
                </Button>
              )}
              <Button variant="danger" size="sm" onClick={handleRevokeAll}>
                <LogOut className="w-3.5 h-3.5 mr-1" /> Log Out All Devices
              </Button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sessions.map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                    <Laptop className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {s.device_label || 'Web Browser'}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      IP: {s.ip || '127.0.0.1'} • Last active: {new Date(s.last_seen_at).toLocaleTimeString()}
                    </div>
                  </div>
                </div>

                <button
                  onClick={() => handleRevokeSession(s.id)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Revoke session"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </Card>

        {/* Login History Card */}
        <Card className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-teal-600" />
            <h3 className="font-bold text-base text-slate-900 dark:text-white">Recent Login History</h3>
          </div>
          <p className="text-xs text-slate-500">
            Timestamped log of recent authentication events from this account.
          </p>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {loginHistory.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">No recent login records found.</p>
            ) : (
              loginHistory.map((h) => (
                <div key={h.id} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {h.action === 'LOGIN_SUCCESS' ? 'Successful Sign-In' : 'Failed Sign-In Attempt'}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      IP: {h.ip || '127.0.0.1'} • {new Date(h.created_at).toLocaleString()}
                    </div>
                  </div>
                  <Badge variant={h.success ? 'success' : 'danger'}>
                    {h.success ? 'Success' : 'Failed'}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </ShellLayout>
  );
}
