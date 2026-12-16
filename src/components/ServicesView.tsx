import { useState, type FormEvent } from 'react';
import { Calendar, Plus, Settings2, Trash2, X } from 'lucide-react';
import {
  createRole,
  createService,
  deleteRole,
  deleteService,
  updateRole,
  updateService,
} from '../lib/api.ts';
import type {
  BootstrapPayload,
  ChurchService,
  LiturgicalRole,
  ServiceRequirement,
} from '../types.ts';

interface ServicesViewProps {
  data: BootstrapPayload;
  onRefresh: () => Promise<void>;
}

function formatDateDe(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function ServicesView({ data, onRefresh }: ServicesViewProps) {
  const [editingService, setEditingService] = useState<ChurchService | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showRolesModal, setShowRolesModal] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Service form state
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState(data.settings.defaultLocation);
  const [dateStr, setDateStr] = useState('');
  const [startTime, setStartTime] = useState('10:30');
  const [endTime, setEndTime] = useState('11:30');
  const [notes, setNotes] = useState('');
  const [repeatWeeks, setRepeatWeeks] = useState(1);
  const [reqCounts, setReqCounts] = useState<Record<number, number>>({});
  const [saving, setSaving] = useState(false);

  // Role editor state
  const [roleName, setRoleName] = useState('');
  const [roleCode, setRoleCode] = useState('');
  const [roleDesc, setRoleDesc] = useState('');
  const [editingRole, setEditingRole] = useState<LiturgicalRole | null>(null);

  const roleMap = new Map(data.roles.map((r) => [r.id, r]));

  const openCreateModal = () => {
    setError(null);
    setEditingService(null);
    setIsCreating(true);
    setTitle('Sonntags-Hochamt');
    setLocation(data.settings.defaultLocation);
    const nextSun = new Date();
    nextSun.setDate(nextSun.getDate() + ((7 - nextSun.getDay()) % 7 || 7));
    const y = nextSun.getFullYear();
    const m = String(nextSun.getMonth() + 1).padStart(2, '0');
    const d = String(nextSun.getDate()).padStart(2, '0');
    setDateStr(`${y}-${m}-${d}`);
    setStartTime('10:30');
    setEndTime('11:45');
    setNotes('');
    setRepeatWeeks(1);
    const defaults: Record<number, number> = {};
    data.roles.forEach((r, idx) => {
      defaults[r.id] = idx === 1 ? 2 : idx < 3 ? 1 : 0;
    });
    setReqCounts(defaults);
  };

  const openEditModal = (svc: ChurchService) => {
    setError(null);
    setIsCreating(false);
    setEditingService(svc);
    setTitle(svc.title);
    setLocation(svc.location);
    setDateStr(svc.startsAt.slice(0, 10));
    setStartTime(svc.startsAt.slice(11, 16));
    setEndTime(svc.endsAt.slice(11, 16));
    setNotes(svc.notes);
    setRepeatWeeks(1);
    const map: Record<number, number> = {};
    data.roles.forEach((r) => {
      map[r.id] = svc.requirements.find((q) => q.roleId === r.id)?.count ?? 0;
    });
    setReqCounts(map);
  };

  const applyTemplate = (preset: 'hochamt' | 'vorabend' | 'fest' | 'werktag') => {
    const next: Record<number, number> = {};
    if (preset === 'hochamt') {
      setTitle('Sonntags-Hochamt');
      setStartTime('10:30');
      setEndTime('11:45');
      data.roles.forEach((r, i) => {
        next[r.id] = i === 1 ? 2 : i < 3 ? 1 : 0;
      });
    } else if (preset === 'vorabend') {
      setTitle('Vorabendmesse');
      setStartTime('18:00');
      setEndTime('19:00');
      data.roles.forEach((r, i) => {
        next[r.id] = i === 1 ? 2 : i === 2 ? 1 : 0;
      });
    } else if (preset === 'fest') {
      setTitle('Festliches Hochamt');
      setStartTime('10:00');
      setEndTime('11:30');
      data.roles.forEach((r, i) => {
        next[r.id] = i === 1 ? 2 : 1;
      });
    } else {
      setTitle('Werktagsmesse');
      setStartTime('18:30');
      setEndTime('19:15');
      data.roles.forEach((r, i) => {
        next[r.id] = i === 1 ? 2 : 0;
      });
    }
    setReqCounts(next);
  };

  const handleSaveService = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const requirements: ServiceRequirement[] = Object.entries(reqCounts)
      .map(([roleId, count]) => ({ roleId: Number(roleId), count: Number(count) }))
      .filter((r) => r.count > 0);

    if (requirements.length === 0) {
      setError('Bitte mindestens eine benötigte Dienstart (Anzahl ≥ 1) festlegen.');
      return;
    }

    setSaving(true);
    try {
      const startsAt = `${dateStr}T${startTime}`;
      const endsAt = `${dateStr}T${endTime}`;
      if (editingService) {
        await updateService(editingService.id, {
          title: title.trim(),
          location: location.trim(),
          startsAt,
          endsAt,
          notes: notes.trim(),
          requirements,
        });
      } else {
        await createService({
          title: title.trim(),
          location: location.trim(),
          startsAt,
          endsAt,
          notes: notes.trim(),
          requirements,
          repeatWeeks,
        });
      }
      await onRefresh();
      setIsCreating(false);
      setEditingService(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteService = async (id: number) => {
    try {
      await deleteService(id);
      await onRefresh();
      if (editingService?.id === id) setEditingService(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    }
  };

  const handleSaveRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!roleName.trim() || !roleCode.trim()) return;
    setError(null);
    try {
      if (editingRole) {
        await updateRole(editingRole.id, {
          name: roleName.trim(),
          shortCode: roleCode.trim(),
          description: roleDesc.trim(),
        });
      } else {
        await createRole({
          name: roleName.trim(),
          shortCode: roleCode.trim(),
          description: roleDesc.trim(),
        });
      }
      setEditingRole(null);
      setRoleName('');
      setRoleCode('');
      setRoleDesc('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dienstart konnte nicht gespeichert werden.');
    }
  };

  const handleDeleteRole = async (id: number) => {
    try {
      await deleteRole(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dienstart konnte nicht gelöscht werden.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E2DACD] pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
            Liturgischer Kalender
          </p>
          <h2 className="font-serif text-3xl font-semibold text-[#1C1917] mt-1">
            Gottesdienste &amp; Dienstarten
          </h2>
          <p className="text-sm text-[#6E655B] mt-1">
            Erfassen Sie Einzeltermine oder wöchentliche Serien und bestimmen Sie die benötigten Dienstarten.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowRolesModal(true)}
            className="inline-flex items-center gap-2 border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#F3EFE6] text-[#1C1917] px-4 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Settings2 className="w-4 h-4 text-[#6B1D2F]" />
            <span>Dienstarten ({data.roles.length})</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-4 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Gottesdienst erfassen</span>
          </button>
        </div>
      </div>

      {error && !isCreating && !editingService && !showRolesModal && (
        <div className="border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {/* Services Table */}
      <div className="border border-[#E2DACD] bg-[#FFFFFF] overflow-x-auto">
        {data.services.length === 0 ? (
          <div className="p-10 text-center">
            <Calendar className="w-8 h-8 text-[#6E655B] mx-auto mb-3" />
            <p className="text-sm text-[#6E655B]">
              Noch keine Gottesdienste hinterlegt.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-2 bg-[#6B1D2F] text-[#FBF9F5] px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Ersten Gottesdienst eintragen
            </button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2DACD] bg-[#F3EFE6] text-xs font-medium text-[#6E655B]">
                <th className="py-3 px-4 whitespace-nowrap">Datum &amp; Zeit</th>
                <th className="py-3 px-4 whitespace-nowrap">Gottesdienst</th>
                <th className="py-3 px-4 whitespace-nowrap">Kirche / Ort</th>
                <th className="py-3 px-4 whitespace-nowrap">Rollenbedarf</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">Aktion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DACD] text-sm">
              {data.services.map((svc) => {
                const totalNeeded = svc.requirements.reduce((sum, r) => sum + r.count, 0);
                const breakdown = svc.requirements
                  .map((r) => `${r.count}× ${roleMap.get(r.roleId)?.name ?? 'Dienst'}`)
                  .join(' · ');

                return (
                  <tr key={svc.id} className="hover:bg-[#FBF9F5]">
                    <td className="py-3 px-4 font-mono tabular-nums text-xs whitespace-nowrap">
                      <div className="text-[#1C1917] font-medium">{formatDateDe(svc.startsAt)}</div>
                      <div className="text-[#6E655B]">
                        {svc.startsAt.slice(11, 16)} – {svc.endsAt.slice(11, 16)} Uhr
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#1C1917]">{svc.title}</div>
                      {svc.notes && (
                        <div className="text-xs text-[#6E655B] mt-0.5">{svc.notes}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6E655B] whitespace-nowrap">
                      {svc.location}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#1C1917]">
                      <span className="font-mono tabular-nums font-medium">{totalNeeded} Plätze</span>
                      {breakdown && <span className="text-[#6E655B]"> · {breakdown}</span>}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(svc)}
                        className="border border-[#E2DACD] px-2.5 py-1 text-xs text-[#1C1917] hover:bg-[#F3EFE6] mr-2 cursor-pointer"
                      >
                        Bearbeiten
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteService(svc.id)}
                        aria-label={`${svc.title} löschen`}
                        className="p-1 border border-[#E2DACD] text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Create / Edit Service Modal */}
      {(isCreating || editingService) && (
        <div className="fixed inset-0 z-50 bg-[#1C1917]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#FBF9F5] border border-[#E2DACD] p-6 md:p-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[#E2DACD] pb-4 mb-5">
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
                  {editingService ? 'Gottesdienst bearbeiten' : 'Neuer Gottesdienst'}
                </p>
                <h3 className="font-serif text-2xl font-semibold text-[#1C1917] mt-1">
                  {editingService ? editingService.title : 'Gottesdienst oder Serie anlegen'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsCreating(false);
                  setEditingService(null);
                }}
                className="p-1 text-[#6E655B] hover:text-[#1C1917] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingService && (
              <div className="mb-5">
                <p className="text-xs text-[#6E655B] mb-2">Schnellvorlage anwenden:</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'hochamt', label: 'Sonntags-Hochamt' },
                    { id: 'vorabend', label: 'Vorabendmesse' },
                    { id: 'fest', label: 'Festliches Hochamt' },
                    { id: 'werktag', label: 'Werktagsmesse' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyTemplate(p.id as 'hochamt' | 'vorabend' | 'fest' | 'werktag')}
                      className="border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#F3EFE6] px-3 py-1 text-xs text-[#1C1917] cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && (
              <div className="mb-4 border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
                {error}
              </div>
            )}

            <form onSubmit={handleSaveService} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#6E655B] mb-1">
                  Bezeichnung / Anlass *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E655B] mb-1">
                  Kirche / Ort
                </label>
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#6E655B] mb-1">Datum *</label>
                  <input
                    type="date"
                    required
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6E655B] mb-1">Beginn *</label>
                  <input
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6E655B] mb-1">Ende *</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {!editingService && (
                <div>
                  <label className="block text-xs font-medium text-[#6E655B] mb-1">
                    Wöchentliche Serie (Anzahl Wochen, 1 = Einzeltermin)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={repeatWeeks}
                    onChange={(e) => setRepeatWeeks(Math.max(1, Number(e.target.value) || 1))}
                    className="w-32 border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              )}

              <div>
                <p className="text-xs font-medium text-[#6E655B] mb-2">
                  Benötigte Dienstarten &amp; Anzahl
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {data.roles.map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2"
                    >
                      <span className="text-sm text-[#1C1917]">
                        {r.name} <span className="font-mono text-xs text-[#6E655B]">({r.shortCode})</span>
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={12}
                        value={reqCounts[r.id] ?? 0}
                        onChange={(e) =>
                          setReqCounts((prev) => ({
                            ...prev,
                            [r.id]: Math.max(0, Number(e.target.value) || 0),
                          }))
                        }
                        className="w-16 border border-[#E2DACD] bg-[#FBF9F5] px-2 py-1 text-sm text-right font-mono tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6E655B] mb-1">
                  Hinweise für Ministranten (z. B. Treffpunkt Sakristei)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-[#E2DACD]">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreating(false);
                    setEditingService(null);
                  }}
                  className="border border-[#E2DACD] bg-[#FFFFFF] px-4 py-2 text-sm text-[#1C1917] cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-[#6B1D2F] hover:bg-[#541524] disabled:opacity-60 text-[#FBF9F5] px-5 py-2 text-sm font-medium cursor-pointer"
                >
                  {saving ? 'Speichert...' : 'Speichern'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Liturgical Roles Config Modal */}
      {showRolesModal && (
        <div className="fixed inset-0 z-50 bg-[#1C1917]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#FBF9F5] border border-[#E2DACD] p-6 md:p-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[#E2DACD] pb-4 mb-5">
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
                  Liturgische Rollen
                </p>
                <h3 className="font-serif text-2xl font-semibold text-[#1C1917] mt-1">
                  Dienstarten verwalten
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowRolesModal(false);
                  setEditingRole(null);
                }}
                className="p-1 text-[#6E655B] hover:text-[#1C1917] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRole} className="space-y-3 border-b border-[#E2DACD] pb-5 mb-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <input
                    type="text"
                    required
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    placeholder="Bezeichnung (z. B. Fackelträger)"
                    className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    value={roleCode}
                    onChange={(e) => setRoleCode(e.target.value)}
                    placeholder="Kürzel (FT)"
                    className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm font-mono uppercase"
                  />
                </div>
              </div>
              <input
                type="text"
                value={roleDesc}
                onChange={(e) => setRoleDesc(e.target.value)}
                placeholder="Kurze Beschreibung (optional)"
                className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-4 py-2 text-xs font-medium cursor-pointer"
                >
                  {editingRole ? 'Rolle aktualisieren' : 'Rolle hinzufügen'}
                </button>
                {editingRole && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingRole(null);
                      setRoleName('');
                      setRoleCode('');
                      setRoleDesc('');
                    }}
                    className="border border-[#E2DACD] px-3 py-2 text-xs cursor-pointer"
                  >
                    Abbrechen
                  </button>
                )}
              </div>
            </form>

            <div className="divide-y divide-[#E2DACD] border border-[#E2DACD] bg-[#FFFFFF]">
              {data.roles.map((r) => (
                <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">
                      {r.name}{' '}
                      <span className="font-mono text-xs text-[#6B1D2F]">({r.shortCode})</span>
                    </p>
                    {r.description && <p className="text-xs text-[#6E655B]">{r.description}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRole(r);
                        setRoleName(r.name);
                        setRoleCode(r.shortCode);
                        setRoleDesc(r.description);
                      }}
                      className="text-xs text-[#1C1917] hover:underline cursor-pointer"
                    >
                      Bearbeiten
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRole(r.id)}
                      className="text-xs text-[#991B1B] hover:underline cursor-pointer"
                    >
                      Löschen
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
