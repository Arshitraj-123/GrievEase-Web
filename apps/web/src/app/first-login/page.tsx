'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  AuthLayout,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  PasswordField,
  TextField,
  Button,
  Alert,
  RecoveryCodesGrid,
} from '@grievease/ui';
import { ShieldAlert, KeyRound, ArrowRight, CheckCircle2 } from 'lucide-react';
import { api } from '@/lib/api-client';
import { useAccessibility } from '@/components/AccessibilityProvider';
import { isAdminRole, Role } from '@grievease/contracts';

const DEFAULT_QUESTIONS = [
  'What was the name of your first elementary school?',
  'In what town or city did your parents meet?',
  'What is the name of your favourite childhood book?',
];

function FirstLoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextUrl = searchParams?.get('next') || '';

  const { t, locale, setLocale } = useAccessibility();

  const [user, setUser] = useState<any | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [questions, setQuestions] = useState<{ ordinal: number; questionText: string; answer: string }[]>([
    { ordinal: 1, questionText: DEFAULT_QUESTIONS[0]!, answer: '' },
    { ordinal: 2, questionText: DEFAULT_QUESTIONS[1]!, answer: '' },
    { ordinal: 3, questionText: DEFAULT_QUESTIONS[2]!, answer: '' },
  ]);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [isBackupConfirmed, setIsBackupConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    api
      .getProfile()
      .then((profile) => {
        setUser(profile);
        setIsAdmin(isAdminRole(profile.role as Role));
      })
      .catch(() => {
        router.push('/login');
      });
  }, [router]);

  const minLength = isAdmin ? 14 : 10;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < minLength) {
      setError(
        isAdmin
          ? t.auth.adminPasswordHint
          : `Password must be at least ${minLength} characters.`
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (!isAdmin) {
      for (const q of questions) {
        if (!q.answer || q.answer.trim().length < 6) {
          setError('Each security answer must be at least 6 characters long.');
          return;
        }
      }
    }

    setIsLoading(true);

    try {
      const res = await api.firstLogin({
        newPassword,
        confirmPassword,
        questions: isAdmin ? undefined : questions,
      });

      if (res.recoveryCodes && res.recoveryCodes.length > 0) {
        setRecoveryCodes(res.recoveryCodes);
      } else {
        proceedToDestination();
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update credentials. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const proceedToDestination = () => {
    if (nextUrl) {
      router.push(nextUrl);
    } else if (isAdmin) {
      router.push('/admin');
    } else {
      router.push('/app');
    }
  };

  return (
    <AuthLayout LinkComponent={Link} currentLocale={locale} onLocaleChange={setLocale}>
      <div className="w-full">
        <Card className="border border-slate-200/90 dark:border-slate-800 shadow-xl bg-white dark:bg-slate-900 rounded-2xl overflow-hidden">
          <CardHeader className="space-y-1.5 pb-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 w-fit mb-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Mandatory First-Run Action</span>
            </div>
            <CardTitle className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {recoveryCodes ? t.auth.recoveryCodesTitle : t.auth.firstLoginTitle}
            </CardTitle>
            <CardDescription className="text-xs text-slate-600 dark:text-slate-400">
              {recoveryCodes ? t.auth.recoveryCodesNotice : t.auth.firstLoginSubtitle}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {error && <Alert variant="danger">{error}</Alert>}

            {recoveryCodes ? (
              <div className="space-y-4">
                <RecoveryCodesGrid
                  codes={recoveryCodes}
                  isConfirmed={isBackupConfirmed}
                  onConfirmChange={setIsBackupConfirmed}
                />

                <Button
                  variant="primary"
                  size="lg"
                  disabled={!isBackupConfirmed}
                  className="w-full font-bold"
                  onClick={proceedToDestination}
                  rightIcon={<ArrowRight className="w-5 h-5" />}
                >
                  Confirm & Enter GrievEase
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-xl text-xs space-y-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    Signing in as: {user?.full_name || user?.username} ({user?.role})
                  </span>
                  <p className="text-slate-500">
                    {isAdmin ? t.auth.adminPasswordHint : t.auth.residentPasswordHint}
                  </p>
                </div>

                <PasswordField
                  label={t.auth.newPasswordLabel}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  showStrengthMeter
                  minStrengthLength={minLength}
                  required
                />

                <PasswordField
                  label={t.auth.confirmPasswordLabel}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />

                {!isAdmin && (
                  <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                        {t.auth.recoveryQuestionsTitle}
                      </h4>
                      <p className="text-xs text-slate-500">{t.auth.recoveryQuestionsSubtitle}</p>
                    </div>

                    {questions.map((q, idx) => (
                      <div key={q.ordinal} className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          Question {q.ordinal}: {q.questionText}
                        </label>
                        <TextField
                          placeholder="Your memorable answer (min 6 chars)"
                          value={q.answer}
                          onChange={(e) => {
                            const updated = [...questions];
                            updated[idx]!.answer = e.target.value;
                            setQuestions(updated);
                          }}
                          required
                        />
                      </div>
                    ))}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  className="w-full font-bold shadow-md shadow-teal-900/10"
                  isLoading={isLoading}
                  rightIcon={<ArrowRight className="w-5 h-5" />}
                >
                  {t.auth.firstLoginButton}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </AuthLayout>
  );
}

export default function FirstLoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600">
          Loading credentials...
        </div>
      }
    >
      <FirstLoginContent />
    </React.Suspense>
  );
}
