import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Check,
  FileDown,
  Lock,
  RefreshCw,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  deleteRoster,
  generateRoster,
  swapAssignments,
  updateAssignment,
  updateRoster,
} from '../lib/api.ts';
import { exportRosterToPdf } from '../lib/pdfExport.ts';
import type {
  AltarServer,
  Assignment,
  BootstrapPayload,
  ChurchService,
  Roster,
} from '../types.ts';

interface RosterViewProps {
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

export function RosterView({ data, onRefresh }: RosterViewProps) {
  const [selectedRosterId, setSelectedRosterId] = useState<number | null>(
    data.rosters[0]?.id ?? null,
  );
  const [showGenerator, setShowGenerator] = useState(data.rosters.length === 0);
  const [editingSlot, setEditingSlot] = useState<Assignment | null>(null);
  const [swapSourceId, setSwapSourceId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Generator form state
  const defaultDates = useMemo(() => {
    if (data.services.length > 0) {
      const sorted = [...data.services].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      return {
        start: sorted[0].startsAt.slice(0, 10),
        end: sorted[sorted.length - 1].startsAt.slice(0, 10),
      };
    }
    const today = new Date();
    const end = new Date();
    end.setDate(end.getDate() + 30);
    return {
      start: today.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
    };
  }, [data.services]);

  const [genTitle, setGenTitle] = useState('Ministrantenplan');
  const [genStart, setGenStart] = useState(defaultDates.start);
  const [genEnd, setGenEnd] = useState(defaultDates.end);
  const [prioritizeSiblings, setPrioritizeSiblings] = useState(data.settings.prioritizeSiblings);
  const [prioritizePartners, setPrioritizePartners] = useState(data.settings.prioritizePartners);
  const [fairnessWeight, setFairnessWeight] = useState(3);
  const [minRestDays, setMinRestDays] = useState(data.settings.minRestDays);
  const [preserveLocked, setPreserveLocked] = useState(true);
  const [generating, setGenerating] = useState(false);

  const activeRoster: Roster | null =
    data.rosters.find((r) => r.id === selectedRosterId) ?? data.rosters[0] ?? null;

  const serviceMap = new Map(data.services.map((s) => [s.id, s]));
  const roleMap = new Map(data.roles.map((r) => [r.id, r]));
  const serverMap = new Map(data.servers.map((s) => [s.id, s]));
  const groupMap = new Map(data.siblingGroups.map((g) => [g.id, g.familyName]));

  // Live fairness & pairing statistics for activeRoster
  const rosterSummary = useMemo(() => {
    if (!activeRoster) return null;
    const countMap = new Map<number, number>();
    for (const s of data.servers) {
      if (s.active) countMap.set(s.id, 0);
    }
    const byService = new Map<number, AltarServer[]>();
    let filled = 0;

    for (const a of activeRoster.assignments) {
      if (a.serverId !== null) {
        filled += 1;
        countMap.set(a.serverId, (countMap.get(a.serverId) ?? 0) + 1);
        const srv = serverMap.get(a.serverId);
        if (srv) {
          const list = byService.get(a.serviceId) ?? [];
          list.push(srv);
          byService.set(a.serviceId, list);
        }
      }
    }

    let siblingPairings = 0;
    let partnerPairings = 0;
    for (const list of byService.values()) {
      const groups = new Map<number, number>();
      const ids = new Set(list.map((s) => s.id));
      for (const s of list) {
        if (s.siblingGroupId !== null) {
          groups.set(s.siblingGroupId, (groups.get(s.siblingGroupId) ?? 0) + 1);
        }
        if (s.partnerServerId !== null && s.id < s.partnerServerId && ids.has(s.partnerServerId)) {
          partnerPairings += 1;
        }
      }
      for (const c of groups.values()) {
        if (c >= 2) siblingPairings += 1;
      }
    }

    const counts = Array.from(countMap.entries())
      .map(([id, cnt]) => {
        const s = serverMap.get(id);
        return { id, name: s ? `${s.firstName} ${s.lastName}` : `#${id}`, count: cnt };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'));

    return {
      total: activeRoster.assignments.length,
      filled,
      open: activeRoster.assignments.length - filled,
      siblingPairings,
      partnerPairings,
      counts,
    };
  }, [activeRoster, data.servers]);

  // Group assignments by service chronologically
  const servicesInRoster = useMemo(() => {
    if (!activeRoster) return [];
    const ids = Array.from(new Set(activeRoster.assignments.map((a) => a.serviceId)));
    return ids
      .map((id) => serviceMap.get(id))
      .filter((s): s is ChurchService => Boolean(s))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }, [activeRoster, data.services]);

  const handleGenerate = async (e: FormEvent, regenerateExisting = false) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setGenerating(true);
    try {
      const res = await generateRoster({
        title: regenerateExisting && activeRoster ? activeRoster.title : genTitle.trim(),
        startDate: regenerateExisting && activeRoster ? activeRoster.startDate : genStart,
        endDate: regenerateExisting && activeRoster ? activeRoster.endDate : genEnd,
        serviceIds: [],
        prioritizeSiblings,
        prioritizePartners,
        fairnessWeight,
        minRestDays,
        preserveLocked: regenerateExisting ? preserveLocked : false,
        existingRosterId: regenerateExisting && activeRoster ? activeRoster.id : undefined,
      });
      await onRefresh();
      setSelectedRosterId(res.roster.id);
      setShowGenerator(false);
      setNotice(
        `Plan „${res.roster.title}“ erstellt: ${res.stats.filledSlots} von ${res.stats.totalSlots} Plätzen besetzt (${res.stats.siblingPairings} Geschwister-Kopplungen).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Plangenerierung fehlgeschlagen.');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleStatus = async (roster: Roster) => {
    setError(null);
    try {
      const nextStatus = roster.status === 'published' ? 'draft' : 'published';
      await updateRoster(roster.id, { status: nextStatus });
      await onRefresh();
      setNotice(
        nextStatus === 'published'
          ? 'Dienstplan veröffentlicht — persönliche iCal-Abo-Feeds sind aktualisiert.'
          : 'Dienstplan wieder auf Entwurf gesetzt.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Status konnte nicht geändert werden.');
    }
  };

  const handleDeleteRoster = async (id: number) => {
    setError(null);
    try {
      await deleteRoster(id);
      await onRefresh();
      setSelectedRosterId(null);
      setNotice('Dienstplan gelöscht.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.');
    }
  };

  const handleSlotClick = async (slot: Assignment) => {
    setError(null);
    if (swapSourceId !== null) {
      if (swapSourceId === slot.id) {
        setSwapSourceId(null);
        return;
      }
      try {
        await swapAssignments(swapSourceId, slot.id);
        setSwapSourceId(null);
        await onRefresh();
        setNotice('Beide Dienste wurden getauscht und automatisch fixiert.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Tausch fehlgeschlagen.');
      }
      return;
    }
    setEditingSlot(slot);
  };

  const handleAssignServer = async (slotId: number, serverId: number | null, lockSlot = true) => {
    setError(null);
    try {
      await updateAssignment(slotId, { serverId, locked: lockSlot });
      await onRefresh();
      setEditingSlot(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Zuweisung fehlgeschlagen.');
    }
  };

  const handleToggleLock = async (slot: Assignment) => {
    try {
      await updateAssignment(slot.id, { locked: !slot.locked });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sperrstatus konnte nicht geändert werden.');
    }
  };

  // Evaluate candidate suitability for the slot editing modal
  const evaluatedCandidates = useMemo(() => {
    if (!editingSlot || !activeRoster) return [];
    const svc = serviceMap.get(editingSlot.serviceId);
    if (!svc) return [];
    const dateStr = svc.startsAt.slice(0, 10);

    const assignedInService = activeRoster.assignments
      .filter((a) => a.serviceId === svc.id && a.id !== editingSlot.id && a.serverId !== null)
      .map((a) => a.serverId as number);
    const assignedSet = new Set(assignedInService);

    const countMap = new Map<number, number>();
    for (const a of activeRoster.assignments) {
      if (a.serverId !== null) {
        countMap.set(a.serverId, (countMap.get(a.serverId) ?? 0) + 1);
      }
    }

    return data.servers
      .filter((s) => s.active)
      .map((srv) => {
        const hasRole = srv.roleIds.includes(editingSlot.roleId);
        const alreadyInService = assignedSet.has(srv.id);
        const absence = srv.absences.find(
          (ab) => dateStr >= ab.startDate && dateStr <= ab.endDate,
        );
        const siblingPresent =
          srv.siblingGroupId !== null &&
          assignedInService.some((otherId) => serverMap.get(otherId)?.siblingGroupId === srv.siblingGroupId);
        const partnerPresent =
          srv.partnerServerId !== null && assignedSet.has(srv.partnerServerId);

        const count = countMap.get(srv.id) ?? 0;

        let rank = 0;
        if (alreadyInService) rank -= 1000;
        if (absence) rank -= 500;
        if (!hasRole) rank -= 100;
        if (siblingPresent) rank += 80;
        if (partnerPresent) rank += 70;
        rank -= count * 10;

        return {
          srv,
          hasRole,
          alreadyInService,
          absence,
          siblingPresent,
          partnerPresent,
          count,
          rank,
        };
      })
      .sort((a, b) => b.rank - a.rank || a.srv.firstName.localeCompare(b.srv.firstName, 'de'));
  }, [editingSlot, activeRoster, data.servers]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-[#E2DACD] pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
            Automatische Einteilung &amp; Bearbeitung
          </p>
          <h2 className="font-serif text-3xl font-semibold text-[#1C1917] mt-1">
            Dienstplan-Werkstatt
          </h2>
          <p className="text-sm text-[#6E655B] mt-1">
            Erstellen Sie Pläne automatisch mit Geschwister- und Team-Paar-Kopplung und passen Sie jede Rolle direkt an.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {data.rosters.length > 0 && (
            <select
              value={activeRoster?.id ?? ''}
              onChange={(e) => setSelectedRosterId(Number(e.target.value))}
              className="border border-[#E2DACD] bg-[#FFFFFF] px-3 py-2 text-sm text-[#1C1917] focus:border-[#6B1D2F] focus:outline-none"
            >
              {data.rosters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.status === 'published' ? 'Veröffentlicht' : 'Entwurf'})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowGenerator((v) => !v)}
            className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-4 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4" />
            <span>Neuen Plan generieren</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="border border-[#166534]/30 bg-[#F0FDF4] px-4 py-3 text-sm text-[#166534] flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline cursor-pointer">
            Ausblenden
          </button>
        </div>
      )}

      {error && (
        <div className="border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      {swapSourceId !== null && (
        <div className="border border-[#6B1D2F] bg-[#F6ECEF] px-4 py-3 text-sm text-[#6B1D2F] flex items-center justify-between">
          <span>
            Tausch-Modus aktiv: Klicken Sie nun auf einen zweiten Dienst-Slot im Plan, um beide Ministranten zu tauschen.
          </span>
          <button
            type="button"
            onClick={() => setSwapSourceId(null)}
            className="text-xs font-medium underline cursor-pointer"
          >
            Abbrechen
          </button>
        </div>
      )}

      {/* Generator Configuration Panel */}
      {showGenerator && (
        <form
          onSubmit={(e) => handleGenerate(e, false)}
          className="border border-[#E2DACD] bg-[#FFFFFF] p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#E2DACD] pb-3">
            <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
              Planungsregeln &amp; Zeitraum festlegen
            </h3>
            {data.rosters.length > 0 && (
              <button
                type="button"
                onClick={() => setShowGenerator(false)}
                className="text-xs text-[#6E655B] hover:text-[#1C1917] cursor-pointer"
              >
                Schließen
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#6E655B] mb-1">
                Titel des Dienstplans *
              </label>
              <input
                type="text"
                required
                value={genTitle}
                onChange={(e) => setGenTitle(e.target.value)}
                placeholder="z. B. Dienstplan Januar 2027"
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1">Von *</label>
              <input
                type="date"
                required
                value={genStart}
                onChange={(e) => setGenStart(e.target.value)}
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1">Bis *</label>
              <input
                type="date"
                required
                value={genEnd}
                onChange={(e) => setGenEnd(e.target.value)}
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-1">
            <label className="flex items-start gap-2.5 border border-[#E2DACD] bg-[#FBF9F5] p-3.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={prioritizeSiblings}
                onChange={(e) => setPrioritizeSiblings(e.target.checked)}
                className="accent-[#6B1D2F] w-4 h-4 mt-0.5"
              />
              <div>
                <div className="font-medium text-[#1C1917]">Geschwister gemeinsam</div>
                <div className="text-xs text-[#6E655B] mt-0.5">
                  Geschwistergruppen bevorzugt in denselben Gottesdienst einteilen.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 border border-[#E2DACD] bg-[#FBF9F5] p-3.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={prioritizePartners}
                onChange={(e) => setPrioritizePartners(e.target.checked)}
                className="accent-[#6B1D2F] w-4 h-4 mt-0.5"
              />
              <div>
                <div className="font-medium text-[#1C1917]">Feste Team-Paare</div>
                <div className="text-xs text-[#6E655B] mt-0.5">
                  Definierte Tandem-Partner nach Möglichkeit gemeinsam einteilen.
                </div>
              </div>
            </label>

            <div className="border border-[#E2DACD] bg-[#FBF9F5] p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#1C1917]">Mindest-Ruhetage</span>
                <input
                  type="number"
                  min={0}
                  max={21}
                  value={minRestDays}
                  onChange={(e) => setMinRestDays(Math.max(0, Number(e.target.value) || 0))}
                  className="w-16 border border-[#E2DACD] bg-[#FFFFFF] px-2 py-1 text-right font-mono tabular-nums"
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#1C1917]">Fairness-Faktor</span>
                <input
                  type="range"
                  min={1}
                  max={5}
                  value={fairnessWeight}
                  onChange={(e) => setFairnessWeight(Number(e.target.value))}
                  className="w-24 accent-[#6B1D2F]"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-[#E2DACD]">
            <button
              type="submit"
              disabled={generating}
              className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] disabled:opacity-60 text-[#FBF9F5] px-5 py-2 text-sm font-medium cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{generating ? 'Berechne Einteilung...' : 'Automatischen Plan erstellen'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Active Roster View */}
      {!activeRoster ? (
        <div className="border border-[#E2DACD] bg-[#FFFFFF] p-12 text-center">
          <p className="font-serif text-2xl text-[#1C1917]">Noch kein Dienstplan vorhanden</p>
          <p className="text-sm text-[#6E655B] mt-2">
            Wählen Sie oben Ihren Planungszeitraum und starten Sie die automatische Einteilung.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
          {/* Roster Matrix */}
          <div className="xl:col-span-8 space-y-4">
            {/* Roster Action Bar */}
            <div className="border border-[#E2DACD] bg-[#F3EFE6] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                  {activeRoster.title}
                </h3>
                <p className="text-xs text-[#6E655B] font-mono tabular-nums">
                  {formatDateDe(activeRoster.startDate)} bis {formatDateDe(activeRoster.endDate)} ·{' '}
                  <span
                    className={
                      activeRoster.status === 'published'
                        ? 'text-[#166534] font-medium'
                        : 'text-[#B45309] font-medium'
                    }
                  >
                    {activeRoster.status === 'published' ? 'Veröffentlicht' : 'Entwurf'}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleGenerate({ preventDefault: () => {} } as FormEvent, true)}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#FBF9F5] px-3 py-1.5 text-xs font-medium text-[#1C1917] cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Neu berechnen</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleStatus(activeRoster)}
                  className="inline-flex items-center gap-1.5 border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#FBF9F5] px-3 py-1.5 text-xs font-medium text-[#1C1917] cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5 text-[#166534]" />
                  <span>
                    {activeRoster.status === 'published' ? 'Als Entwurf setzen' : 'Veröffentlichen'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportRosterToPdf({
                      roster: activeRoster,
                      settings: data.settings,
                      services: data.services,
                      roles: data.roles,
                      servers: data.servers,
                      includeNotes: true,
                      includeStats: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>PDF laden</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteRoster(activeRoster.id)}
                  aria-label="Dienstplan löschen"
                  className="p-1.5 border border-[#E2DACD] bg-[#FFFFFF] text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-[#6E655B] px-1">
              <span>
                Klicken Sie auf einen beliebigen Dienst-Platz, um Ministranten zuzuweisen, zu fixieren oder zu tauschen.
              </span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveLocked}
                  onChange={(e) => setPreserveLocked(e.target.checked)}
                  className="accent-[#6B1D2F]"
                />
                <span>Fixierte Plätze bei Neuberechnung behalten</span>
              </label>
            </div>

            {/* Services & Slots */}
            <div className="space-y-4">
              {servicesInRoster.map((svc) => {
                const svcAssignments = activeRoster.assignments
                  .filter((a) => a.serviceId === svc.id)
                  .sort((a, b) => {
                    const ra = roleMap.get(a.roleId)?.sortOrder ?? 99;
                    const rb = roleMap.get(b.roleId)?.sortOrder ?? 99;
                    return ra - rb || a.slotIndex - b.slotIndex;
                  });

                // Detect co-scheduled siblings and team partners in this service
                const assignedServers = svcAssignments
                  .map((a) => (a.serverId ? serverMap.get(a.serverId) : undefined))
                  .filter((s): s is AltarServer => Boolean(s));

                const groupCounts = new Map<number, number>();
                const assignedIds = new Set(assignedServers.map((s) => s.id));
                for (const s of assignedServers) {
                  if (s.siblingGroupId !== null) {
                    groupCounts.set(s.siblingGroupId, (groupCounts.get(s.siblingGroupId) ?? 0) + 1);
                  }
                }

                return (
                  <div key={svc.id} className="border border-[#E2DACD] bg-[#FFFFFF]">
                    <div className="px-5 py-3.5 border-b border-[#E2DACD] bg-[#FBF9F5] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <span className="font-mono tabular-nums text-xs text-[#6B1D2F] font-medium">
                          {formatDateDe(svc.startsAt)} · {svc.startsAt.slice(11, 16)}–{svc.endsAt.slice(11, 16)} Uhr
                        </span>
                        <h4 className="font-serif text-lg font-semibold text-[#1C1917]">
                          {svc.title}
                        </h4>
                      </div>
                      <span className="text-xs text-[#6E655B]">{svc.location}</span>
                    </div>

                    <div className="divide-y divide-[#E2DACD]">
                      {svcAssignments.map((slot) => {
                        const role = roleMap.get(slot.roleId);
                        const srv = slot.serverId ? serverMap.get(slot.serverId) : undefined;
                        const isSiblingCo =
                          srv?.siblingGroupId !== null &&
                          srv?.siblingGroupId !== undefined &&
                          (groupCounts.get(srv.siblingGroupId) ?? 0) >= 2;
                        const isPartnerCo =
                          srv?.partnerServerId !== null &&
                          srv?.partnerServerId !== undefined &&
                          assignedIds.has(srv.partnerServerId);

                        const dateStr = svc.startsAt.slice(0, 10);
                        const hasAbsence = srv?.absences.some(
                          (ab) => dateStr >= ab.startDate && dateStr <= ab.endDate,
                        );
                        const isSwapSource = swapSourceId === slot.id;

                        return (
                          <div
                            key={slot.id}
                            className={`px-5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                              isSwapSource ? 'bg-[#F6ECEF]' : 'hover:bg-[#FBF9F5]'
                            }`}
                          >
                            <div className="flex items-center gap-4 min-w-0">
                              <span className="font-mono text-xs text-[#6E655B] w-10 shrink-0">
                                {role?.shortCode ?? 'DI'}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs text-[#6E655B]">
                                  {role?.name ?? 'Dienst'}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleSlotClick(slot)}
                                  className={`text-sm font-medium text-left cursor-pointer hover:underline ${
                                    srv ? 'text-[#1C1917]' : 'text-[#991B1B]'
                                  }`}
                                >
                                  {srv ? `${srv.firstName} ${srv.lastName}` : 'Unbesetzt — jetzt zuweisen'}
                                </button>
                                {(isSiblingCo || isPartnerCo || hasAbsence) && (
                                  <div className="text-xs text-[#6E655B] mt-0.5">
                                    {isSiblingCo && srv?.siblingGroupId && (
                                      <span className="text-[#166534]">
                                        Geschwister ({groupMap.get(srv.siblingGroupId)})
                                      </span>
                                    )}
                                    {isSiblingCo && isPartnerCo && ' · '}
                                    {isPartnerCo && (
                                      <span className="text-[#6B1D2F]">Team-Paar</span>
                                    )}
                                    {hasAbsence && (
                                      <span className="text-[#991B1B] font-medium ml-2">
                                        Warnung: Abwesenheit eingetragen!
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setSwapSourceId(isSwapSource ? null : slot.id)}
                                title="Mit anderem Platz tauschen"
                                className={`p-1.5 border border-[#E2DACD] cursor-pointer ${
                                  isSwapSource
                                    ? 'bg-[#6B1D2F] text-[#FBF9F5]'
                                    : 'text-[#6E655B] hover:text-[#1C1917]'
                                }`}
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleLock(slot)}
                                title={slot.locked ? 'Fixierung aufheben' : 'Zuweisung fixieren'}
                                className={`p-1.5 border border-[#E2DACD] cursor-pointer ${
                                  slot.locked
                                    ? 'bg-[#F3EFE6] text-[#6B1D2F]'
                                    : 'text-[#6E655B] hover:text-[#1C1917]'
                                }`}
                              >
                                {slot.locked ? (
                                  <Lock className="w-3.5 h-3.5" />
                                ) : (
                                  <Unlock className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Fairness & Stats Panel */}
          {rosterSummary && (
            <aside className="xl:col-span-4 space-y-6">
              <div className="border border-[#E2DACD] bg-[#FFFFFF] p-6 space-y-4">
                <h3 className="font-serif text-xl font-semibold text-[#1C1917] border-b border-[#E2DACD] pb-3">
                  Plan-Auswertung
                </h3>
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs text-[#6E655B]">Besetzungsquote</p>
                    <p className="font-mono tabular-nums text-2xl font-medium text-[#1C1917] mt-1">
                      {rosterSummary.filled}/{rosterSummary.total}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E655B]">Offene Plätze</p>
                    <p
                      className={`font-mono tabular-nums text-2xl font-medium mt-1 ${
                        rosterSummary.open > 0 ? 'text-[#991B1B]' : 'text-[#166534]'
                      }`}
                    >
                      {rosterSummary.open}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E655B]">Geschwister-Kopplungen</p>
                    <p className="font-mono tabular-nums text-xl font-medium text-[#1C1917] mt-1">
                      {rosterSummary.siblingPairings}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6E655B]">Team-Paar-Dienste</p>
                    <p className="font-mono tabular-nums text-xl font-medium text-[#1C1917] mt-1">
                      {rosterSummary.partnerPairings}
                    </p>
                  </div>
                </div>
              </div>

              <div className="border border-[#E2DACD] bg-[#FFFFFF]">
                <div className="px-6 py-4 border-b border-[#E2DACD] bg-[#F3EFE6]">
                  <h4 className="font-serif text-lg font-semibold text-[#1C1917]">
                    Einsätze je Ministrant
                  </h4>
                </div>
                <div className="divide-y divide-[#E2DACD] max-h-[460px] overflow-y-auto">
                  {rosterSummary.counts.map((c) => (
                    <div
                      key={c.id}
                      className="px-5 py-2.5 flex items-center justify-between text-sm"
                    >
                      <span className="text-[#1C1917]">{c.name}</span>
                      <span className="font-mono tabular-nums text-xs font-medium text-[#6B1D2F]">
                        {c.count} {c.count === 1 ? 'Dienst' : 'Dienste'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Slot Assignment Modal */}
      {editingSlot && (
        <div className="fixed inset-0 z-50 bg-[#1C1917]/40 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#FBF9F5] border border-[#E2DACD] p-6 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between border-b border-[#E2DACD] pb-3 mb-4">
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
                  Dienst-Platz besetzen
                </p>
                <h3 className="font-serif text-xl font-semibold text-[#1C1917] mt-1">
                  {roleMap.get(editingSlot.roleId)?.name ?? 'Dienst'} ·{' '}
                  {serviceMap.get(editingSlot.serviceId)?.title ?? ''}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="p-1 text-[#6E655B] hover:text-[#1C1917] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-[#E2DACD] border border-[#E2DACD] bg-[#FFFFFF] flex-1">
              <button
                type="button"
                onClick={() => handleAssignServer(editingSlot.id, null, false)}
                className="w-full px-4 py-3 text-left text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
              >
                Platz unbesetzt lassen (Zuweisung entfernen)
              </button>
              {evaluatedCandidates.map(
                ({
                  srv,
                  hasRole,
                  alreadyInService,
                  absence,
                  siblingPresent,
                  partnerPresent,
                  count,
                }) => {
                  const isCurrent = editingSlot.serverId === srv.id;
                  return (
                    <button
                      key={srv.id}
                      type="button"
                      disabled={alreadyInService}
                      onClick={() => handleAssignServer(editingSlot.id, srv.id, true)}
                      className={`w-full px-4 py-3 text-left flex items-center justify-between gap-3 transition-colors ${
                        alreadyInService
                          ? 'opacity-45 cursor-not-allowed bg-[#F3EFE6]/50'
                          : 'hover:bg-[#FBF9F5] cursor-pointer'
                      } ${isCurrent ? 'bg-[#F6ECEF]' : ''}`}
                    >
                      <div>
                        <div className="text-sm font-medium text-[#1C1917]">
                          {srv.firstName} {srv.lastName}
                          {isCurrent && ' (Aktuell)'}
                        </div>
                        <div className="text-xs text-[#6E655B] mt-0.5">
                          {siblingPresent && (
                            <span className="text-[#166534] font-medium">
                              Geschwisterkind im Dienst ·{' '}
                            </span>
                          )}
                          {partnerPresent && (
                            <span className="text-[#6B1D2F] font-medium">
                              Team-Partner im Dienst ·{' '}
                            </span>
                          )}
                          {alreadyInService && 'Bereits in diesem Gottesdienst · '}
                          {absence && (
                            <span className="text-[#991B1B]">
                              Abwesend ({absence.reason || 'Sperrzeit'}) ·{' '}
                            </span>
                          )}
                          {!hasRole && 'Rolle nicht hinterlegt · '}
                          {hasRole && !alreadyInService && !absence && 'Geeignet'}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs text-[#6E655B] shrink-0">
                        {count}×
                      </span>
                    </button>
                  );
                },
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
