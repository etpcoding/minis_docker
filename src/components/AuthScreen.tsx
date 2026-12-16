import { useState, type FormEvent } from 'react';
import { Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { loginAccount, setupAdminAccount } from '../lib/api.ts';
import type { UserAccount } from '../types.ts';

interface AuthScreenProps {
  needsSetup: boolean;
  onAuthenticated: (token: string, user: UserAccount) => void;
}

export function AuthScreen({ needsSetup, onAuthenticated }: AuthScreenProps) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsSetup && password !== passwordConfirm) {
      setError('Die beiden Passwörter stimmen nicht überein.');
      return;
    }

    setSubmitting(true);
    try {
      if (needsSetup) {
        const res = await setupAdminAccount({
          username: username.trim(),
          displayName: displayName.trim(),
          password,
        });
        onAuthenticated(res.token, res.user);
      } else {
        const res = await loginAccount({
          username: username.trim(),
          password,
        });
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex flex-col justify-center items-center px-6 py-12">
      <div className="w-full max-w-md border border-[#E2DACD] bg-[#FFFFFF] p-8 md:p-10">
        <div className="border-b border-[#E2DACD] pb-6 mb-6">
          <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
            Pfarrei-Verwaltung &amp; Dienstplanung
          </p>
          <h1 className="font-serif text-4xl font-semibold text-[#1C1917] mt-2 leading-tight">
            Ministrantenamt
          </h1>
          <p className="text-sm text-[#6E655B] mt-2 leading-relaxed">
            {needsSetup
              ? 'Ersteinrichtung: Legen Sie das erste Administrator-Konto für die Oberministranten an.'
              : 'Melden Sie sich mit Ihrem Oberministranten-Konto an, um Register und Dienstpläne zu verwalten.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {needsSetup && (
            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1.5">
                Anzeigename (z. B. Max Mustermann)
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Oberministrant / Name"
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#6B1D2F] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#6E655B] mb-1.5">
              Benutzername
            </label>
            <input
              type="text"
              required
              minLength={3}
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="z. B. obermini_lukas"
              className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#6B1D2F] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#6E655B] mb-1.5">
              Passwort
            </label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mindestens 6 Zeichen"
              className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#6B1D2F] focus:outline-none"
            />
          </div>

          {needsSetup && (
            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1.5">
                Passwort bestätigen
              </label>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={passwordConfirm}
                onChange={(e) => setPasswordConfirm(e.target.value)}
                placeholder="Passwort wiederholen"
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#6B1D2F] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full mt-2 inline-flex items-center justify-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] disabled:opacity-60 text-[#FBF9F5] px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            {needsSetup ? (
              <ShieldCheck className="w-4 h-4 shrink-0" />
            ) : (
              <Lock className="w-4 h-4 shrink-0" />
            )}
            <span>
              {submitting
                ? 'Bitte warten...'
                : needsSetup
                  ? 'Administrator-Konto anlegen'
                  : 'Anmelden'}
            </span>
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-[#E2DACD] flex items-center justify-between text-xs text-[#6E655B]">
          <span>Selbst gehostet · SQLite-Datenbank</span>
          {needsSetup && (
            <span className="inline-flex items-center gap-1 text-[#6B1D2F]">
              <UserPlus className="w-3.5 h-3.5" />
              <span>Ersteinrichtung</span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
