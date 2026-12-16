import { useState } from 'react';
import { Calendar, Check, Copy, FileDown, RefreshCw, Search } from 'lucide-react';
import { regenerateIcalToken } from '../lib/api.ts';
import { exportRosterToPdf } from '../lib/pdfExport.ts';
import type { BootstrapPayload, Roster } from '../types.ts';

interface ExportsViewProps {
  data: BootstrapPayload;
  onRefresh: () => Promise<void>;
}

export function ExportsView({ data, onRefresh }: ExportsViewProps) {
  const [selectedRosterId, setSelectedRosterId] = useState<number | null>(
    data.rosters[0]?.id ?? null,
  );
  const [includeNotes, setIncludeNotes] = useState(true);
  const [includeStats, setIncludeStats] = useState(true);
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const selectedRoster: Roster | null =
    data.rosters.find((r) => r.id === selectedRosterId) ?? data.rosters[0] ?? null;

  const baseUrl = window.location.origin;

  const copySubscriptionUrl = async (serverId: number, token: string) => {
    const url = `${baseUrl}/api/ical/${token}.ics`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(serverId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Fallback if clipboard API blocked
      setCopiedId(null);
    }
  };

  const handleRegenerateToken = async (serverId: number) => {
    await regenerateIcalToken(serverId);
    await onRefresh();
  };

  const filteredServers = data.servers.filter((s) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return `${s.firstName} ${s.lastName}`.toLowerCase().includes(q);
  });

  const groupMap = new Map(data.siblingGroups.map((g) => [g.id, g.familyName]));

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E2DACD] pb-5">
        <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
          Ausgabe &amp; Verteilung
        </p>
        <h2 className="font-serif text-3xl font-semibold text-[#1C1917] mt-1">
          PDF-Druck &amp; Individualisierte iCal-Kalender
        </h2>
        <p className="text-sm text-[#6E655B] mt-1 max-w-2xl">
          Laden Sie den formatierten Gesamtplan als A4-PDF herunter oder geben Sie jedem Ministranten seinen persönlichen Kalender als .ics-Datei oder Abo-Link.
        </p>
      </div>

      {/* PDF Export Section */}
      <section className="border border-[#E2DACD] bg-[#FFFFFF] p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E2DACD] pb-4">
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
              01. Gesamtdienstplan als PDF ausgeben
            </h3>
            <p className="text-xs text-[#6E655B] mt-0.5">
              Druckfertige A4-Übersicht für den Aushang in der Sakristei und den Versand an Familien.
            </p>
          </div>
          {data.rosters.length > 0 && (
            <select
              value={selectedRoster?.id ?? ''}
              onChange={(e) => setSelectedRosterId(Number(e.target.value))}
              className="border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm"
            >
              {data.rosters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} ({r.status === 'published' ? 'Veröffentlicht' : 'Entwurf'})
                </option>
              ))}
            </select>
          )}
        </div>

        {selectedRoster ? (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap gap-6">
              <label className="flex items-center gap-2 text-sm text-[#1C1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeNotes}
                  onChange={(e) => setIncludeNotes(e.target.checked)}
                  className="accent-[#6B1D2F] w-4 h-4"
                />
                <span>Hinweise &amp; Geschwister-Vermerke drucken</span>
              </label>
              <label className="flex items-center gap-2 text-sm text-[#1C1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStats}
                  onChange={(e) => setIncludeStats(e.target.checked)}
                  className="accent-[#6B1D2F] w-4 h-4"
                />
                <span>Einsatz-Statistik beifügen</span>
              </label>
            </div>

            <button
              type="button"
              onClick={() =>
                exportRosterToPdf({
                  roster: selectedRoster,
                  settings: data.settings,
                  services: data.services,
                  roles: data.roles,
                  servers: data.servers,
                  includeNotes,
                  includeStats,
                })
              }
              className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-5 py-2.5 text-sm font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileDown className="w-4 h-4" />
              <span>PDF herunterladen</span>
            </button>
          </div>
        ) : (
          <p className="text-sm text-[#6E655B]">
            Bitte erstellen Sie zuerst einen Dienstplan in der Dienstplan-Werkstatt.
          </p>
        )}
      </section>

      {/* Individualized iCal Section */}
      <section className="border border-[#E2DACD] bg-[#FFFFFF]">
        <div className="px-6 py-4 border-b border-[#E2DACD] bg-[#F3EFE6] flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
              02. Individualisierte iCal-Kalender (.ics)
            </h3>
            <p className="text-xs text-[#6E655B] mt-0.5">
              Jeder Link enthält ausschließlich die persönlichen Dienste des jeweiligen Ministranten (inklusive Rolle und eingeteilter Geschwister).
            </p>
          </div>
          <div className="relative w-full md:w-64">
            <Search className="w-4 h-4 text-[#6E655B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Ministrant filtern..."
              className="w-full border border-[#E2DACD] bg-[#FFFFFF] pl-9 pr-3 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="divide-y divide-[#E2DACD]">
          {filteredServers.map((srv) => {
            const countInSelected = selectedRoster
              ? selectedRoster.assignments.filter((a) => a.serverId === srv.id).length
              : 0;
            const downloadHref = selectedRoster
              ? `/api/ical/${srv.icalToken}.ics?rosterId=${selectedRoster.id}&download=1`
              : `/api/ical/${srv.icalToken}.ics?download=1`;
            const family = srv.siblingGroupId ? groupMap.get(srv.siblingGroupId) : null;

            return (
              <div
                key={srv.id}
                className="px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FBF9F5]"
              >
                <div>
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 text-[#6B1D2F] shrink-0" />
                    <span className="text-sm font-semibold text-[#1C1917]">
                      {srv.firstName} {srv.lastName}
                    </span>
                    {family && <span className="text-xs text-[#6E655B]">· {family}</span>}
                  </div>
                  <p className="text-xs text-[#6E655B] mt-1 font-mono tabular-nums pl-6">
                    {selectedRoster
                      ? `${countInSelected} Einsätze in „${selectedRoster.title}“`
                      : 'Noch kein Dienstplan ausgewählt'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={downloadHref}
                    className="inline-flex items-center gap-1.5 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-3.5 py-1.5 text-xs font-medium whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>.ics herunterladen</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => copySubscriptionUrl(srv.id, srv.icalToken)}
                    className="inline-flex items-center gap-1.5 border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#F3EFE6] text-[#1C1917] px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    {copiedId === srv.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#166534]" />
                        <span>Link kopiert</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Abo-Link kopieren</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRegenerateToken(srv.id)}
                    title="Kalender-Link neu generieren (alten Link ungültig machen)"
                    className="p-1.5 border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#F3EFE6] text-[#6E655B] hover:text-[#1C1917] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
