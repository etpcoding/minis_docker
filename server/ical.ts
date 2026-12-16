import type {
  AltarServer,
  Assignment,
  ChurchService,
  LiturgicalRole,
  ParishSettings,
  Roster,
} from '../src/types.ts';

function escapeIcalText(input: string): string {
  return input
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatLocalIcalDateTime(isoLocal: string): string {
  // Input format: YYYY-MM-DDTHH:mm (or with seconds)
  const cleaned = isoLocal.replace(/[-:]/g, '');
  const [datePart, timePart = '090000'] = cleaned.split('T');
  const paddedTime = timePart.padEnd(6, '0').slice(0, 6);
  return `${datePart}T${paddedTime}`;
}

function formatUtcStamp(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const hh = String(date.getUTCHours()).padStart(2, '0');
  const mm = String(date.getUTCMinutes()).padStart(2, '0');
  const ss = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

function foldLine(line: string): string {
  if (line.length <= 74) return line;
  const chunks: string[] = [];
  let offset = 0;
  chunks.push(line.slice(0, 74));
  offset = 74;
  while (offset < line.length) {
    chunks.push(' ' + line.slice(offset, offset + 73));
    offset += 73;
  }
  return chunks.join('\r\n');
}

export function buildIndividualIcal(params: {
  server: AltarServer;
  settings: ParishSettings;
  rosters: Roster[];
  services: ChurchService[];
  roles: LiturgicalRole[];
  allServers: AltarServer[];
  rosterIdFilter?: number;
}): string {
  const { server, settings, rosters, services, roles, allServers, rosterIdFilter } = params;

  const serviceMap = new Map(services.map((s) => [s.id, s]));
  const roleMap = new Map(roles.map((r) => [r.id, r]));
  const serverMap = new Map(allServers.map((s) => [s.id, s]));

  // If rosterIdFilter is given, export that exact roster (useful for preview/draft download).
  // Otherwise use published rosters; if none are published yet, fall back to all rosters so links work immediately.
  const hasPublished = rosters.some((r) => r.status === 'published');
  const eligibleRosters = rosterIdFilter
    ? rosters.filter((r) => r.id === rosterIdFilter)
    : hasPublished
      ? rosters.filter((r) => r.status === 'published')
      : rosters;

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ministrantenamt//Pfarrei Dienstplan//DE',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcalText(`Ministrantenplan · ${server.firstName} ${server.lastName}`)}`,
    `X-WR-CALDESC:${escapeIcalText(`Persönliche Ministrantendienste in ${settings.parishName}`)}`,
    'X-WR-TIMEZONE:Europe/Berlin',
    'BEGIN:VTIMEZONE',
    'TZID:Europe/Berlin',
    'X-LIC-LOCATION:Europe/Berlin',
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0200',
    'TZNAME:CEST',
    'DTSTART:19700329T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0200',
    'TZOFFSETTO:+0100',
    'TZNAME:CET',
    'DTSTART:19701025T030000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
  ];

  const dtStamp = formatUtcStamp(new Date());

  for (const roster of eligibleRosters) {
    const myAssignments = roster.assignments.filter((a) => a.serverId === server.id);

    // Group assignments by service for lookup of co-scheduled siblings/partners
    const byService = new Map<number, Assignment[]>();
    for (const a of roster.assignments) {
      const list = byService.get(a.serviceId) ?? [];
      list.push(a);
      byService.set(a.serviceId, list);
    }

    for (const a of myAssignments) {
      const svc = serviceMap.get(a.serviceId);
      if (!svc) continue;
      const role = roleMap.get(a.roleId);

      const coAssignments = (byService.get(svc.id) ?? []).filter(
        (other) => other.serverId !== null && other.serverId !== server.id,
      );

      const coSiblings: string[] = [];
      const coOthers: string[] = [];
      for (const other of coAssignments) {
        const otherServer = other.serverId ? serverMap.get(other.serverId) : undefined;
        if (!otherServer) continue;
        const otherRole = roleMap.get(other.roleId);
        const label = `${otherServer.firstName} ${otherServer.lastName}${otherRole ? ` (${otherRole.name})` : ''}`;
        if (server.siblingGroupId !== null && otherServer.siblingGroupId === server.siblingGroupId) {
          coSiblings.push(label);
        } else {
          coOthers.push(label);
        }
      }

      const descParts: string[] = [
        `Pfarrei: ${settings.parishName}`,
        `Dienstplan: ${roster.title}`,
        `Eingeteilte Rolle: ${role ? role.name : 'Ministrantendienst'}`,
      ];
      if (coSiblings.length > 0) {
        descParts.push(`Geschwister im selben Dienst: ${coSiblings.join(', ')}`);
      }
      if (coOthers.length > 0) {
        descParts.push(`Weitere Ministranten: ${coOthers.join(', ')}`);
      }
      if (svc.notes) {
        descParts.push(`Hinweis: ${svc.notes}`);
      }

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:ministrantenamt-${roster.id}-${a.id}@ministrantenamt.local`);
      lines.push(`DTSTAMP:${dtStamp}`);
      lines.push(`DTSTART;TZID=Europe/Berlin:${formatLocalIcalDateTime(svc.startsAt)}`);
      lines.push(`DTEND;TZID=Europe/Berlin:${formatLocalIcalDateTime(svc.endsAt)}`);
      lines.push(
        foldLine(
          `SUMMARY:${escapeIcalText(`${role ? role.name : 'Dienst'}: ${svc.title}`)}`,
        ),
      );
      lines.push(foldLine(`LOCATION:${escapeIcalText(svc.location)}`));
      lines.push(foldLine(`DESCRIPTION:${escapeIcalText(descParts.join('\n'))}`));
      lines.push('STATUS:CONFIRMED');
      lines.push('END:VEVENT');
    }
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
