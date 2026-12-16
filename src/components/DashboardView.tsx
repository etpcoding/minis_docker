import { ArrowRight, Calendar, FileText, Sliders, Users } from 'lucide-react';
import type { BootstrapPayload } from '../types.ts';

export type NavTab =
  | 'dashboard'
  | 'rosters'
  | 'services'
  | 'servers'
  | 'fields'
  | 'exports'
  | 'settings';

interface DashboardViewProps {
  data: BootstrapPayload;
  onNavigate: (tab: NavTab) => void;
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

export function DashboardView({ data, onNavigate }: DashboardViewProps) {
  const activeServers = data.servers.filter((s) => s.active);
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingServices = data.services
    .filter((s) => s.startsAt.slice(0, 10) >= todayIso)
    .slice(0, 6);

  const latestRoster = data.rosters[0] ?? null;
  const openSlotsInLatest = latestRoster
    ? latestRoster.assignments.filter((a) => a.serverId === null).length
    : 0;

  const roleMap = new Map(data.roles.map((r) => [r.id, r]));

  return (
    <div className="space-y-8">
      {/* Editorial Hero Header */}
      <div className="border-b border-[#E2DACD] pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
            {data.settings.parishSubtitle || 'Pfarrei-Verwaltung'}
          </p>
          <h2 className="font-serif text-3xl lg:text-4xl font-semibold text-[#1C1917] mt-1">
            {data.settings.parishName}
          </h2>
          <p className="text-sm text-[#6E655B] mt-2 max-w-2xl leading-relaxed">
            Zentrale Übersicht über Ministrantenregister, geplante Gottesdienste und aktuelle Dienstpläne mit automatischer Geschwister- und Team-Paar-Einteilung.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('rosters')}
            className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-4 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>Dienstplan erstellen</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('exports')}
            className="inline-flex items-center gap-2 border border-[#E2DACD] bg-[#FFFFFF] hover:bg-[#F3EFE6] text-[#1C1917] px-4 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="w-4 h-4 text-[#6B1D2F]" />
            <span>PDF &amp; iCal Export</span>
          </button>
        </div>
      </div>

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-[#E2DACD] bg-[#FFFFFF] divide-y sm:divide-y-0 sm:divide-x divide-[#E2DACD]">
        <div className="p-5">
          <p className="text-xs text-[#6E655B]">Aktive Ministranten</p>
          <p className="font-mono tabular-nums text-3xl font-medium text-[#1C1917] mt-2">
            {activeServers.length}
          </p>
          <p className="text-xs text-[#6E655B] mt-1">
            {data.servers.length} insgesamt im Register
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6E655B]">Geschwistergruppen</p>
          <p className="font-mono tabular-nums text-3xl font-medium text-[#1C1917] mt-2">
            {data.siblingGroups.length}
          </p>
          <p className="text-xs text-[#6E655B] mt-1">
            {data.customFields.length} eigene Erfassungsfelder
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6E655B]">Kommende Gottesdienste</p>
          <p className="font-mono tabular-nums text-3xl font-medium text-[#1C1917] mt-2">
            {upcomingServices.length}
          </p>
          <p className="text-xs text-[#6E655B] mt-1">
            {data.roles.length} konfigurierte Dienstarten
          </p>
        </div>
        <div className="p-5">
          <p className="text-xs text-[#6E655B]">Aktueller Dienstplan</p>
          <p className="font-mono tabular-nums text-3xl font-medium text-[#1C1917] mt-2">
            {latestRoster ? `${latestRoster.assignments.length - openSlotsInLatest}/${latestRoster.assignments.length}` : '—'}
          </p>
          <p className="text-xs text-[#6E655B] mt-1">
            {latestRoster
              ? openSlotsInLatest === 0
                ? 'Alle Dienste besetzt'
                : `${openSlotsInLatest} Plätze noch offen`
              : 'Noch kein Plan generiert'}
          </p>
        </div>
      </div>

      {/* Main Split Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Upcoming Services */}
        <section className="lg:col-span-7 border border-[#E2DACD] bg-[#FFFFFF]">
          <div className="px-6 py-4 border-b border-[#E2DACD] bg-[#F3EFE6] flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-4 h-4 text-[#6B1D2F]" />
              <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                Nächste Gottesdienste
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('services')}
              className="text-xs font-medium text-[#6B1D2F] hover:underline cursor-pointer whitespace-nowrap"
            >
              Alle verwalten
            </button>
          </div>

          {upcomingServices.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[#6E655B]">
                Noch keine bevorstehenden Gottesdienste eingetragen.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('services')}
                className="mt-4 inline-flex items-center gap-2 bg-[#6B1D2F] text-[#FBF9F5] px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Ersten Gottesdienst anlegen
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E2DACD]">
              {upcomingServices.map((svc) => {
                const reqSummary = svc.requirements
                  .map((r) => {
                    const role = roleMap.get(r.roleId);
                    return `${r.count}× ${role ? role.shortCode : 'Dienst'}`;
                  })
                  .join(' · ');
                return (
                  <div
                    key={svc.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#FBF9F5] transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#1C1917]">{svc.title}</p>
                      <p className="text-xs text-[#6E655B] mt-0.5">
                        {svc.location}
                        {reqSummary ? ` · ${reqSummary}` : ''}
                      </p>
                    </div>
                    <div className="text-left sm:text-right font-mono tabular-nums text-xs text-[#1C1917] shrink-0">
                      <div>{formatDateDe(svc.startsAt)}</div>
                      <div className="text-[#6E655B]">
                        {svc.startsAt.slice(11, 16)} – {svc.endsAt.slice(11, 16)} Uhr
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Actions & Latest Roster */}
        <section className="lg:col-span-5 space-y-6">
          <div className="border border-[#E2DACD] bg-[#FFFFFF]">
            <div className="px-6 py-4 border-b border-[#E2DACD] bg-[#F3EFE6]">
              <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                Aktueller Dienstplan
              </h3>
            </div>
            <div className="p-6">
              {latestRoster ? (
                <div className="space-y-4">
                  <div>
                    <p className="text-base font-semibold text-[#1C1917]">
                      {latestRoster.title}
                    </p>
                    <p className="text-xs text-[#6E655B] mt-1 font-mono tabular-nums">
                      {formatDateDe(latestRoster.startDate)} – {formatDateDe(latestRoster.endDate)} ·{' '}
                      {latestRoster.status === 'published' ? 'Veröffentlicht' : 'Entwurf'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('rosters')}
                      className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-4 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Plan bearbeiten
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('exports')}
                      className="inline-flex items-center gap-2 border border-[#E2DACD] hover:bg-[#F3EFE6] text-[#1C1917] px-4 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                    >
                      PDF &amp; iCal ausgeben
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-[#6E655B]">
                    Es wurde noch kein Dienstplan erstellt. Nutzen Sie den automatischen Planer, um Dienste fair und geschwistergerecht zu verteilen.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate('rosters')}
                    className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] text-[#FBF9F5] px-4 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Automatischen Plan starten
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="border border-[#E2DACD] bg-[#FFFFFF]">
            <div className="px-6 py-4 border-b border-[#E2DACD] bg-[#F3EFE6]">
              <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                Stammdaten &amp; Konfiguration
              </h3>
            </div>
            <div className="divide-y divide-[#E2DACD]">
              <button
                type="button"
                onClick={() => onNavigate('servers')}
                className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[#FBF9F5] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Users className="w-4 h-4 text-[#6B1D2F] shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">Ministranten-Register</p>
                    <p className="text-xs text-[#6E655B]">
                      Geschwister, Team-Paare, Rollen &amp; Abwesenheiten
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#6E655B]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('fields')}
                className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-[#FBF9F5] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Sliders className="w-4 h-4 text-[#6B1D2F] shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-[#1C1917]">Individuelle Datenfelder</p>
                    <p className="text-xs text-[#6E655B]">
                      Eigene Erfassungsfelder für die Pfarrei konfigurieren
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#6E655B]" />
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
