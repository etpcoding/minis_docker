import { useState, type FormEvent } from 'react';
import { CalendarOff, Plus, Search, Trash2, Users, X } from 'lucide-react';
import {
  addAbsence,
  createServer,
  createSiblingGroup,
  deleteAbsence,
  deleteServer,
  deleteSiblingGroup,
  updateServer,
} from '../lib/api.ts';
import type { AltarServer, BootstrapPayload, CustomFieldDefinition } from '../types.ts';

interface ServersViewProps {
  data: BootstrapPayload;
  onRefresh: () => Promise<void>;
}

function formatCustomValue(
  field: CustomFieldDefinition,
  val: string | number | boolean | undefined,
): string {
  if (val === undefined || val === '') return '—';
  if (field.fieldType === 'boolean') return val ? 'Ja' : 'Nein';
  return String(val);
}

export function ServersView({ data, onRefresh }: ServersViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [editingServer, setEditingServer] = useState<AltarServer | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showGroupsPanel, setShowGroupsPanel] = useState(false);
  const [newFamilyName, setNewFamilyName] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Form state for create/edit modal
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [active, setActive] = useState(true);
  const [siblingGroupId, setSiblingGroupId] = useState<number | null>(null);
  const [partnerServerId, setPartnerServerId] = useState<number | null>(null);
  const [roleIds, setRoleIds] = useState<number[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string | number | boolean>>({});
  const [inlineFamilyName, setInlineFamilyName] = useState('');
  const [saving, setSaving] = useState(false);

  // Absence sub-form state
  const [absStart, setAbsStart] = useState('');
  const [absEnd, setAbsEnd] = useState('');
  const [absReason, setAbsReason] = useState('');

  const groupMap = new Map(data.siblingGroups.map((g) => [g.id, g.familyName]));
  const serverMap = new Map(data.servers.map((s) => [s.id, `${s.firstName} ${s.lastName}`]));
  const roleMap = new Map(data.roles.map((r) => [r.id, r]));
  const tableCustomFields = data.customFields.filter((f) => f.showInTable);

  const openCreateModal = () => {
    setError(null);
    setEditingServer(null);
    setIsCreating(true);
    setFirstName('');
    setLastName('');
    setActive(true);
    setSiblingGroupId(null);
    setPartnerServerId(null);
    setRoleIds(data.roles.slice(0, 2).map((r) => r.id));
    setCustomValues({});
    setInlineFamilyName('');
  };

  const openEditModal = (srv: AltarServer) => {
    setError(null);
    setIsCreating(false);
    setEditingServer(srv);
    setFirstName(srv.firstName);
    setLastName(srv.lastName);
    setActive(srv.active);
    setSiblingGroupId(srv.siblingGroupId);
    setPartnerServerId(srv.partnerServerId);
    setRoleIds(srv.roleIds);
    setCustomValues({ ...srv.customValues });
    setInlineFamilyName('');
    setAbsStart('');
    setAbsEnd('');
    setAbsReason('');
  };

  const closeModal = () => {
    setEditingServer(null);
    setIsCreating(false);
    setError(null);
  };

  const handleToggleRole = (id: number) => {
    setRoleIds((prev) => (prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id]));
  };

  const handleSaveServer = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    // Validate required custom fields
    for (const field of data.customFields) {
      if (field.required) {
        const val = customValues[field.key];
        if (field.fieldType !== 'boolean' && (val === undefined || String(val).trim() === '')) {
          setError(`Bitte Pflichtfeld „${field.label}“ ausfüllen.`);
          return;
        }
      }
    }

    setSaving(true);
    try {
      let targetGroupId = siblingGroupId;
      if (inlineFamilyName.trim()) {
        const created = await createSiblingGroup(inlineFamilyName.trim());
        targetGroupId = created.id;
      }

      const payload = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        active,
        siblingGroupId: targetGroupId,
        partnerServerId,
        roleIds,
        customValues,
      };

      if (editingServer) {
        await updateServer(editingServer.id, payload);
      } else {
        await createServer(payload);
      }
      await onRefresh();
      closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteServer = async (srv: AltarServer) => {
    try {
      await deleteServer(srv.id);
      await onRefresh();
      if (editingServer?.id === srv.id) closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    }
  };

  const handleAddAbsence = async () => {
    if (!editingServer || !absStart) return;
    setError(null);
    try {
      await addAbsence(editingServer.id, {
        startDate: absStart,
        endDate: absEnd || absStart,
        reason: absReason.trim(),
      });
      await onRefresh();
      // Keep modal synced with updated server list
      setAbsStart('');
      setAbsEnd('');
      setAbsReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Abwesenheit konnte nicht gespeichert werden.');
    }
  };

  const handleRemoveAbsence = async (absenceId: number) => {
    try {
      await deleteAbsence(absenceId);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Abwesenheit konnte nicht entfernt werden.');
    }
  };

  const handleCreateFamilyGroup = async (e: FormEvent) => {
    e.preventDefault();
    if (!newFamilyName.trim()) return;
    setError(null);
    try {
      await createSiblingGroup(newFamilyName.trim());
      setNewFamilyName('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Familie konnte nicht angelegt werden.');
    }
  };

  const handleDeleteFamilyGroup = async (id: number) => {
    try {
      await deleteSiblingGroup(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Familie konnte nicht gelöscht werden.');
    }
  };

  const filteredServers = data.servers.filter((srv) => {
    if (statusFilter === 'active' && !srv.active) return false;
    if (statusFilter === 'inactive' && srv.active) return false;
    if (roleFilter !== 'all' && !srv.roleIds.includes(Number(roleFilter))) return false;

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const fullName = `${srv.firstName} ${srv.lastName}`.toLowerCase();
      const fam = srv.siblingGroupId ? (groupMap.get(srv.siblingGroupId) ?? '').toLowerCase() : '';
      return fullName.includes(q) || fam.includes(q);
    }
    return true;
  });

  // Always reflect latest absences from data.servers if editing
  const activeEditingServer = editingServer
    ? data.servers.find((s) => s.id === editingServer.id) ?? editingServer
    : null;

  return (
    <div className="space-y-6">
      <div className="border-b border-[#E2DACD] pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
            Stammdaten &amp; Familienkopplung
          </p>
          <h2 className="font-serif text-3xl font-semibold text-[#1C1917] mt-1">
            Ministranten-Register
          </h2>
          <p className="text-sm text-[#6E655B] mt-1">
            Verwalten Sie aktive Ministranten, Geschwistergruppen, feste Team-Paare, Dienstarten und Abwesenheiten.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setShowGroupsPanel((v) => !v)}
            className="inline-flex items-center gap-2 border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#F3EFE6] text-[#1C1917] px-4 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Users className="w-4 h-4 text-[#6B1D2F]" />
            <span>Geschwistergruppen ({data.siblingGroups.length})</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-4 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Ministrant aufnehmen</span>
          </button>
        </div>
      </div>

      {error && !isCreating && !editingServer && (
        <div className="border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {showGroupsPanel && (
        <div className="border border-[#E2DACD] bg-[#FFFFFF] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
              Geschwistergruppen verwalten
            </h3>
            <button
              type="button"
              onClick={() => setShowGroupsPanel(false)}
              className="text-xs text-[#6E655B] hover:text-[#1C1917] cursor-pointer"
            >
              Schließen
            </button>
          </div>
          <p className="text-xs text-[#6E655B]">
            Ministranten derselben Geschwistergruppe werden bei der automatischen Planerstellung bevorzugt gemeinsam in denselben Gottesdienst eingeteilt.
          </p>
          <form onSubmit={handleCreateFamilyGroup} className="flex flex-wrap gap-3">
            <input
              type="text"
              value={newFamilyName}
              onChange={(e) => setNewFamilyName(e.target.value)}
              placeholder="z. B. Familie Schneider"
              className="flex-1 min-w-[220px] border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
            />
            <button
              type="submit"
              className="bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-4 py-2 text-sm font-medium cursor-pointer whitespace-nowrap"
            >
              Gruppe anlegen
            </button>
          </form>
          {data.siblingGroups.length > 0 && (
            <div className="divide-y divide-[#E2DACD] border-t border-[#E2DACD]">
              {data.siblingGroups.map((g) => {
                const members = data.servers
                  .filter((s) => s.siblingGroupId === g.id)
                  .map((s) => `${s.firstName} ${s.lastName}`);
                return (
                  <div key={g.id} className="py-2.5 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <span className="font-medium text-[#1C1917]">{g.familyName}</span>
                      <span className="text-xs text-[#6E655B] ml-3">
                        {members.length > 0 ? members.join(', ') : 'Noch keine Mitglieder'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteFamilyGroup(g.id)}
                      className="text-xs text-[#991B1B] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Entfernen
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#6E655B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nach Name oder Geschwistergruppe suchen..."
            className="w-full border border-[#E2DACD] bg-[#FFFFFF] pl-9 pr-3.5 py-2 text-sm text-[#1C1917] focus:border-[#6B1D2F] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex border border-[#E2DACD] bg-[#F3EFE6] p-0.5">
            {(['all', 'active', 'inactive'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-[#FFFFFF] text-[#1C1917]'
                    : 'text-[#6E655B] hover:text-[#1C1917]'
                }`}
              >
                {st === 'all' ? 'Alle' : st === 'active' ? 'Aktiv' : 'Pausiert'}
              </button>
            ))}
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-xs text-[#1C1917] focus:border-[#6B1D2F] focus:outline-none"
          >
            <option value="all">Alle Dienstarten</option>
            {data.roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.shortCode})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Servers Data Table */}
      <div className="border border-[#E2DACD] bg-[#FFFFFF] overflow-x-auto">
        {filteredServers.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-[#6E655B]">
              Keine Ministranten gefunden, die den aktuellen Filterkriterien entsprechen.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-4 inline-flex items-center gap-2 bg-[#6B1D2F] text-[#FBF9F5] px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Ministrant anlegen
            </button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2DACD] bg-[#F3EFE6] text-xs font-medium text-[#6E655B]">
                <th className="py-3 px-4 whitespace-nowrap">Name</th>
                <th className="py-3 px-4 whitespace-nowrap">Geschwister / Team-Paar</th>
                <th className="py-3 px-4 whitespace-nowrap">Dienstarten</th>
                {tableCustomFields.map((cf) => (
                  <th key={cf.id} className="py-3 px-4 whitespace-nowrap">
                    {cf.label}
                  </th>
                ))}
                <th className="py-3 px-4 whitespace-nowrap text-right">Abwesenheiten</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2DACD] text-sm">
              {filteredServers.map((srv) => {
                const family = srv.siblingGroupId ? groupMap.get(srv.siblingGroupId) : null;
                const partner = srv.partnerServerId ? serverMap.get(srv.partnerServerId) : null;
                const roleCodes = srv.roleIds
                  .map((rid) => roleMap.get(rid)?.shortCode)
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <tr
                    key={srv.id}
                    onClick={() => openEditModal(srv)}
                    className="hover:bg-[#FBF9F5] transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="font-medium text-[#1C1917]">
                        {srv.firstName} {srv.lastName}
                      </div>
                      <div className="text-xs text-[#6E655B]">
                        {srv.active ? 'Aktiv' : 'Pausiert'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6E655B]">
                      <div>{family ? family : 'Keine Geschwistergruppe'}</div>
                      {partner && <div className="text-[#6B1D2F]">Team-Paar: {partner}</div>}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#1C1917] whitespace-nowrap">
                      {roleCodes || '—'}
                    </td>
                    {tableCustomFields.map((cf) => (
                      <td
                        key={cf.id}
                        className="py-3 px-4 text-xs text-[#1C1917] tabular-nums whitespace-nowrap"
                      >
                        {formatCustomValue(cf, srv.customValues[cf.key])}
                      </td>
                    ))}
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#6E655B] whitespace-nowrap">
                      {srv.absences.length > 0 ? `${srv.absences.length} eingetragen` : 'Keine'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Create / Edit Modal */}
      {(isCreating || activeEditingServer) && (
        <div className="fixed inset-0 z-50 bg-[#1C1917]/40 flex justify-end">
          <div className="w-full max-w-xl bg-[#FBF9F5] h-full overflow-y-auto border-l border-[#E2DACD] p-6 md:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between border-b border-[#E2DACD] pb-4 mb-6">
                <div>
                  <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
                    {activeEditingServer ? 'Profil bearbeiten' : 'Neuer Eintrag'}
                  </p>
                  <h3 className="font-serif text-2xl font-semibold text-[#1C1917] mt-1">
                    {activeEditingServer
                      ? `${activeEditingServer.firstName} ${activeEditingServer.lastName}`
                      : 'Ministrant aufnehmen'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Dialog schließen"
                  className="p-1.5 text-[#6E655B] hover:text-[#1C1917] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {error && (
                <div className="mb-4 border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]">
                  {error}
                </div>
              )}

              <form id="server-form" onSubmit={handleSaveServer} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#6E655B] mb-1">
                      Vorname *
                    </label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#6E655B] mb-1">
                      Nachname *
                    </label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-sm text-[#1C1917] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="accent-[#6B1D2F] w-4 h-4"
                  />
                  <span>Aktiv für die automatische Dienstplanung berücksichtigen</span>
                </label>

                <div className="border-t border-[#E2DACD] pt-4 space-y-4">
                  <p className="text-xs font-medium tracking-wider uppercase text-[#6E655B]">
                    Kopplungen für Dienstplanung
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#6E655B] mb-1">
                        Geschwistergruppe
                      </label>
                      <select
                        value={siblingGroupId ?? ''}
                        onChange={(e) =>
                          setSiblingGroupId(e.target.value ? Number(e.target.value) : null)
                        }
                        className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                      >
                        <option value="">Keine Geschwistergruppe</option>
                        {data.siblingGroups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.familyName}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={inlineFamilyName}
                        onChange={(e) => setInlineFamilyName(e.target.value)}
                        placeholder="Oder neue Familie anlegen..."
                        className="mt-2 w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-1.5 text-xs focus:border-[#6B1D2F] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#6E655B] mb-1">
                        Festes Team-Paar (Tandem)
                      </label>
                      <select
                        value={partnerServerId ?? ''}
                        onChange={(e) =>
                          setPartnerServerId(e.target.value ? Number(e.target.value) : null)
                        }
                        className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                      >
                        <option value="">Kein fester Partner</option>
                        {data.servers
                          .filter((s) => s.id !== activeEditingServer?.id)
                          .map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.firstName} {s.lastName}
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Roles */}
                <div className="border-t border-[#E2DACD] pt-4">
                  <p className="text-xs font-medium tracking-wider uppercase text-[#6E655B] mb-2.5">
                    Beherrschte Dienstarten / Rollen
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {data.roles.map((role) => (
                      <label
                        key={role.id}
                        className="flex items-center gap-2.5 border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm cursor-pointer hover:bg-[#F3EFE6]"
                      >
                        <input
                          type="checkbox"
                          checked={roleIds.includes(role.id)}
                          onChange={() => handleToggleRole(role.id)}
                          className="accent-[#6B1D2F] w-4 h-4"
                        />
                        <span className="font-medium text-[#1C1917]">{role.name}</span>
                        <span className="font-mono text-xs text-[#6E655B] ml-auto">
                          {role.shortCode}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Dynamic Custom Fields */}
                {data.customFields.length > 0 && (
                  <div className="border-t border-[#E2DACD] pt-4 space-y-3">
                    <p className="text-xs font-medium tracking-wider uppercase text-[#6E655B]">
                      Individuelle Pfarrei-Datenfelder
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {data.customFields.map((field) => {
                        const rawVal = customValues[field.key];
                        if (field.fieldType === 'boolean') {
                          return (
                            <label
                              key={field.id}
                              className="sm:col-span-2 flex items-center gap-2.5 border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2.5 text-sm cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={Boolean(rawVal)}
                                onChange={(e) =>
                                  setCustomValues((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.checked,
                                  }))
                                }
                                className="accent-[#6B1D2F] w-4 h-4"
                              />
                              <span>
                                {field.label}
                                {field.required ? ' *' : ''}
                              </span>
                            </label>
                          );
                        }

                        if (field.fieldType === 'select') {
                          return (
                            <div key={field.id}>
                              <label className="block text-xs font-medium text-[#6E655B] mb-1">
                                {field.label}
                                {field.required ? ' *' : ''}
                              </label>
                              <select
                                required={field.required}
                                value={String(rawVal ?? '')}
                                onChange={(e) =>
                                  setCustomValues((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                              >
                                <option value="">Bitte wählen...</option>
                                {field.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        }

                        const inputType =
                          field.fieldType === 'number'
                            ? 'number'
                            : field.fieldType === 'date'
                              ? 'date'
                              : field.fieldType === 'email'
                                ? 'email'
                                : field.fieldType === 'phone'
                                  ? 'tel'
                                  : 'text';

                        return (
                          <div key={field.id}>
                            <label className="block text-xs font-medium text-[#6E655B] mb-1">
                              {field.label}
                              {field.required ? ' *' : ''}
                            </label>
                            <input
                              type={inputType}
                              required={field.required}
                              value={String(rawVal ?? '')}
                              onChange={(e) =>
                                setCustomValues((prev) => ({
                                  ...prev,
                                  [field.key]:
                                    field.fieldType === 'number' && e.target.value !== ''
                                      ? Number(e.target.value)
                                      : e.target.value,
                                }))
                              }
                              className="w-full border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </form>

              {/* Absences Sub-section when editing */}
              {activeEditingServer && (
                <div className="border-t border-[#E2DACD] mt-6 pt-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <CalendarOff className="w-4 h-4 text-[#6B1D2F]" />
                    <p className="text-xs font-medium tracking-wider uppercase text-[#6E655B]">
                      Abwesenheiten &amp; Sperrzeiten
                    </p>
                  </div>

                  {activeEditingServer.absences.length > 0 && (
                    <div className="divide-y divide-[#E2DACD] border border-[#E2DACD] bg-[#FFFFFF]">
                      {activeEditingServer.absences.map((ab) => (
                        <div
                          key={ab.id}
                          className="px-3 py-2 flex items-center justify-between text-xs gap-2"
                        >
                          <div>
                            <span className="font-mono tabular-nums text-[#1C1917]">
                              {ab.startDate} bis {ab.endDate}
                            </span>
                            {ab.reason && (
                              <span className="text-[#6E655B] ml-2">· {ab.reason}</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveAbsence(ab.id)}
                            className="text-[#991B1B] hover:underline cursor-pointer"
                          >
                            Entfernen
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="date"
                      value={absStart}
                      onChange={(e) => setAbsStart(e.target.value)}
                      aria-label="Abwesenheit von"
                      className="border border-[#E2DACD] bg-[#FFFFFF] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="date"
                      value={absEnd}
                      onChange={(e) => setAbsEnd(e.target.value)}
                      aria-label="Abwesenheit bis"
                      className="border border-[#E2DACD] bg-[#FFFFFF] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={absReason}
                      onChange={(e) => setAbsReason(e.target.value)}
                      placeholder="Grund (z. B. Urlaub)"
                      className="border border-[#E2DACD] bg-[#FFFFFF] px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!absStart}
                    onClick={handleAddAbsence}
                    className="border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#F3EFE6] disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-[#1C1917] cursor-pointer"
                  >
                    + Sperrzeit hinzufügen
                  </button>
                </div>
              )}
            </div>

            <div className="border-t border-[#E2DACD] pt-4 mt-6 flex items-center justify-between gap-3">
              {activeEditingServer ? (
                <button
                  type="button"
                  onClick={() => handleDeleteServer(activeEditingServer)}
                  className="inline-flex items-center gap-1.5 text-xs text-[#991B1B] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Löschen</span>
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#F3EFE6] px-4 py-2 text-sm text-[#1C1917] cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  form="server-form"
                  disabled={saving}
                  className="bg-[#6B1D2F] hover:bg-[#541524] disabled:opacity-60 text-[#FBF9F5] px-5 py-2 text-sm font-medium cursor-pointer"
                >
                  {saving ? 'Speichert...' : 'Speichern'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
