import { useState, type FormEvent } from 'react';
import { Server, Shield, Trash2, UserPlus } from 'lucide-react';
import { createUser, deleteUser, updateSettings, updateUser } from '../lib/api.ts';
import type { BootstrapPayload, UserAccount, UserRole } from '../types.ts';

interface SettingsUsersViewProps {
  data: BootstrapPayload;
  currentUser: UserAccount;
  onRefresh: () => Promise<void>;
}

export function SettingsUsersView({
  data,
  currentUser,
  onRefresh,
}: SettingsUsersViewProps) {
  const [parishName, setParishName] = useState(data.settings.parishName);
  const [parishSubtitle, setParishSubtitle] = useState(data.settings.parishSubtitle);
  const [defaultLocation, setDefaultLocation] = useState(data.settings.defaultLocation);
  const [prioritizeSiblings, setPrioritizeSiblings] = useState(data.settings.prioritizeSiblings);
  const [prioritizePartners, setPrioritizePartners] = useState(data.settings.prioritizePartners);
  const [minRestDays, setMinRestDays] = useState(data.settings.minRestDays);
  const [savingSettings, setSavingSettings] = useState(false);

  // User creation form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('oberministrant');
  const [newPassword, setNewPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  // Password reset state
  const [resetUserId, setResetUserId] = useState<number | null>(null);
  const [resetPassword, setResetPassword] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSavingSettings(true);
    try {
      await updateSettings({
        parishName: parishName.trim(),
        parishSubtitle: parishSubtitle.trim(),
        defaultLocation: defaultLocation.trim(),
        prioritizeSiblings,
        prioritizePartners,
        minRestDays,
      });
      await onRefresh();
      setNotice('Pfarrei-Einstellungen wurden gespeichert.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreatingUser(true);
    try {
      await createUser({
        username: newUsername.trim(),
        displayName: newDisplayName.trim(),
        role: newRole,
        password: newPassword,
      });
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      await onRefresh();
      setNotice('Neues Oberministranten-Konto wurde angelegt.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Konto konnte nicht erstellt werden.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleRoleToggle = async (u: UserAccount) => {
    setError(null);
    try {
      await updateUser(u.id, {
        role: u.role === 'admin' ? 'oberministrant' : 'admin',
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rolle konnte nicht geändert werden.');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetUserId || !resetPassword) return;
    setError(null);
    try {
      await updateUser(resetUserId, { password: resetPassword });
      setResetUserId(null);
      setResetPassword('');
      setNotice('Passwort wurde aktualisiert.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passwort konnte nicht geändert werden.');
    }
  };

  const handleDeleteUser = async (id: number) => {
    setError(null);
    try {
      await deleteUser(id);
      await onRefresh();
      setNotice('Konto wurde entfernt.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Konto konnte nicht gelöscht werden.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E2DACD] pb-5">
        <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
          Pfarrei &amp; Team-Zugänge
        </p>
        <h2 className="font-serif text-3xl font-semibold text-[#1C1917] mt-1">
          Einstellungen &amp; Oberministranten
        </h2>
        <p className="text-sm text-[#6E655B] mt-1">
          Konfigurieren Sie Pfarrei-Kopfdaten für PDFs, Planungs-Voreinstellungen und die Konten der Oberministranten.
        </p>
      </div>

      {notice && (
        <div className="border border-[#166534]/30 bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534]">
          {notice}
        </div>
      )}

      {error && (
        <div className="border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Parish Settings */}
        <section className="lg:col-span-5 border border-[#E2DACD] bg-[#FFFFFF] p-6 h-fit">
          <h3 className="font-serif text-xl font-semibold text-[#1C1917] border-b border-[#E2DACD] pb-3 mb-4">
            Pfarrei &amp; Planungs-Standards
          </h3>
          <form onSubmit={handleSaveSettings} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1">
                Name der Pfarrei *
              </label>
              <input
                type="text"
                required
                value={parishName}
                onChange={(e) => setParishName(e.target.value)}
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1">
                Untertitel (erscheint im PDF-Kopf)
              </label>
              <input
                type="text"
                value={parishSubtitle}
                onChange={(e) => setParishSubtitle(e.target.value)}
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1">
                Standard-Kirche / Ort
              </label>
              <input
                type="text"
                value={defaultLocation}
                onChange={(e) => setDefaultLocation(e.target.value)}
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
              />
            </div>

            <div className="border-t border-[#E2DACD] pt-3 space-y-2">
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={prioritizeSiblings}
                  onChange={(e) => setPrioritizeSiblings(e.target.checked)}
                  className="accent-[#6B1D2F] w-4 h-4"
                />
                <span>Geschwister standardmäßig gemeinsam planen</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={prioritizePartners}
                  onChange={(e) => setPrioritizePartners(e.target.checked)}
                  className="accent-[#6B1D2F] w-4 h-4"
                />
                <span>Team-Paare standardmäßig gemeinsam planen</span>
              </label>
              <div className="flex items-center justify-between pt-1">
                <span className="text-sm text-[#1C1917]">Standard-Mindestabstand (Tage)</span>
                <input
                  type="number"
                  min={0}
                  max={21}
                  value={minRestDays}
                  onChange={(e) => setMinRestDays(Math.max(0, Number(e.target.value) || 0))}
                  className="w-20 border border-[#E2DACD] bg-[#FBF9F5] px-2 py-1 text-right font-mono tabular-nums text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="bg-[#6B1D2F] hover:bg-[#541524] disabled:opacity-60 text-[#FBF9F5] px-4 py-2 text-sm font-medium cursor-pointer"
            >
              {savingSettings ? 'Speichert...' : 'Einstellungen speichern'}
            </button>
          </form>
        </section>

        {/* User Management */}
        <section className="lg:col-span-7 space-y-6">
          <div className="border border-[#E2DACD] bg-[#FFFFFF]">
            <div className="px-6 py-4 border-b border-[#E2DACD] bg-[#F3EFE6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#6B1D2F]" />
                <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                  Oberministranten-Konten ({data.users.length})
                </h3>
              </div>
            </div>

            <div className="divide-y divide-[#E2DACD]">
              {data.users.map((u) => (
                <div
                  key={u.id}
                  className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">
                      {u.displayName}
                      {u.id === currentUser.id && (
                        <span className="text-xs text-[#6B1D2F] ml-2">(Sie)</span>
                      )}
                    </p>
                    <p className="text-xs text-[#6E655B] font-mono">
                      @{u.username} · {u.role === 'admin' ? 'Administrator' : 'Oberministrant'}
                    </p>
                  </div>

                  {currentUser.role === 'admin' && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleRoleToggle(u)}
                        className="border border-[#E2DACD] px-2.5 py-1 text-xs text-[#1C1917] hover:bg-[#F3EFE6] cursor-pointer"
                      >
                        {u.role === 'admin' ? 'Zu Oberministrant' : 'Zu Admin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetUserId(u.id);
                          setResetPassword('');
                        }}
                        className="border border-[#E2DACD] px-2.5 py-1 text-xs text-[#1C1917] hover:bg-[#F3EFE6] cursor-pointer"
                      >
                        Passwort
                      </button>
                      {u.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => handleDeleteUser(u.id)}
                          aria-label={`${u.displayName} löschen`}
                          className="p-1.5 border border-[#E2DACD] text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {resetUserId !== null && (
              <form
                onSubmit={handleResetPassword}
                className="p-4 border-t border-[#E2DACD] bg-[#FBF9F5] flex flex-wrap items-center gap-3"
              >
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Neues Passwort (mind. 6 Zeichen)"
                  className="flex-1 min-w-[200px] border border-[#E2DACD] bg-[#FFFFFF] px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  className="bg-[#6B1D2F] text-[#FBF9F5] px-3 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Passwort setzen
                </button>
                <button
                  type="button"
                  onClick={() => setResetUserId(null)}
                  className="text-xs text-[#6E655B] cursor-pointer"
                >
                  Abbrechen
                </button>
              </form>
            )}
          </div>

          {currentUser.role === 'admin' && (
            <div className="border border-[#E2DACD] bg-[#FFFFFF] p-6">
              <h4 className="font-serif text-lg font-semibold text-[#1C1917] mb-3 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#6B1D2F]" />
                <span>Weiteres Konto anlegen</span>
              </h4>
              <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  minLength={2}
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="Anzeigename (z. B. Anna Huber)"
                  className="border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="Benutzername"
                  className="border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
                >
                  <option value="oberministrant">Oberministrant (Planung &amp; Stammdaten)</option>
                  <option value="admin">Administrator (inkl. Benutzerverwaltung)</option>
                </select>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Passwort (mind. 6 Zeichen)"
                  className="border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
                />
                <div className="sm:col-span-2 pt-1">
                  <button
                    type="submit"
                    disabled={creatingUser}
                    className="bg-[#6B1D2F] hover:bg-[#541524] disabled:opacity-60 text-[#FBF9F5] px-4 py-2 text-sm font-medium cursor-pointer"
                  >
                    {creatingUser ? 'Erstellt...' : 'Konto anlegen'}
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="border border-[#E2DACD] bg-[#F3EFE6]/60 p-5 flex items-start gap-3">
            <Server className="w-4 h-4 text-[#6B1D2F] mt-0.5 shrink-0" />
            <div className="text-xs text-[#6E655B] leading-relaxed">
              <strong className="text-[#1C1917]">Docker-Compose-Betrieb &amp; Datensicherung:</strong> Alle Stammdaten, Pläne und benutzerdefinierten Felder werden in einer eingebetteten SQLite-Datenbank (<code className="font-mono">/app/data/ministranten.db</code>) auf dem Docker-Volume <code className="font-mono">ministranten_data</code> gesichert.
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
