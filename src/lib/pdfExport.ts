import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AltarServer,
  ChurchService,
  LiturgicalRole,
  ParishSettings,
  Roster,
} from '../types.ts';

function formatDateDe(isoDateTime: string): string {
  const datePart = isoDateTime.slice(0, 10);
  const d = new Date(`${datePart}T12:00:00`);
  if (Number.isNaN(d.getTime())) return datePart;
  return d.toLocaleDateString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatTimeRangeDe(startsAt: string, endsAt: string): string {
  const start = startsAt.slice(11, 16);
  const end = endsAt.slice(11, 16);
  return end ? `${start} – ${end}` : start;
}

export function exportRosterToPdf(params: {
  roster: Roster;
  settings: ParishSettings;
  services: ChurchService[];
  roles: LiturgicalRole[];
  servers: AltarServer[];
  includeNotes?: boolean;
  includeStats?: boolean;
}): void {
  const {
    roster,
    settings,
    services,
    roles,
    servers,
    includeNotes = true,
    includeStats = false,
  } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const serviceMap = new Map(services.map((s) => [s.id, s]));
  const roleMap = new Map(roles.map((r) => [r.id, r]));
  const serverMap = new Map(servers.map((s) => [s.id, s]));

  // Header band in classical Parchment & Bordeaux editorial style
  doc.setFillColor(251, 249, 245);
  doc.rect(0, 0, 210, 38, 'F');

  doc.setDrawColor(107, 29, 47);
  doc.setLineWidth(0.7);
  doc.line(14, 34, 196, 34);

  doc.setTextColor(107, 29, 47);
  doc.setFont('times', 'bold');
  doc.setFontSize(9.5);
  doc.text(settings.parishName.toUpperCase(), 14, 13);

  doc.setTextColor(28, 25, 23);
  doc.setFont('times', 'bold');
  doc.setFontSize(20);
  doc.text(roster.title, 14, 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110, 101, 91);
  const subtitleLine = `${settings.parishSubtitle ? settings.parishSubtitle + ' · ' : ''}Zeitraum: ${formatDateDe(roster.startDate)} bis ${formatDateDe(roster.endDate)}`;
  doc.text(subtitleLine, 14, 29);

  // Group assignments by service in chronological order
  const serviceIds = Array.from(new Set(roster.assignments.map((a) => a.serviceId)));
  const orderedServices = serviceIds
    .map((id) => serviceMap.get(id))
    .filter((s): s is ChurchService => Boolean(s))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const bodyRows: string[][] = [];

  for (const svc of orderedServices) {
    const svcAssignments = roster.assignments
      .filter((a) => a.serviceId === svc.id)
      .sort((a, b) => {
        const ra = roleMap.get(a.roleId)?.sortOrder ?? 99;
        const rb = roleMap.get(b.roleId)?.sortOrder ?? 99;
        return ra - rb || a.slotIndex - b.slotIndex;
      });

    // Group by role for cleaner editorial rows
    const byRole = new Map<number, string[]>();
    const siblingNotes: string[] = [];
    const seenGroups = new Map<number, string[]>();

    for (const a of svcAssignments) {
      const srv = a.serverId ? serverMap.get(a.serverId) : undefined;
      const name = srv ? `${srv.firstName} ${srv.lastName}` : '[Offen]';
      const list = byRole.get(a.roleId) ?? [];
      list.push(name);
      byRole.set(a.roleId, list);

      if (srv && srv.siblingGroupId !== null) {
        const gList = seenGroups.get(srv.siblingGroupId) ?? [];
        gList.push(srv.firstName);
        seenGroups.set(srv.siblingGroupId, gList);
      }
    }

    for (const names of seenGroups.values()) {
      if (names.length >= 2) {
        siblingNotes.push(`Geschwister: ${names.join(' & ')}`);
      }
    }

    const roleLines = Array.from(byRole.entries()).map(([roleId, names]) => {
      const role = roleMap.get(roleId);
      const roleLabel = role ? `${role.name} (${role.shortCode})` : 'Dienst';
      return `${roleLabel}: ${names.join(', ')}`;
    });

    if (includeNotes && svc.notes) {
      roleLines.push(`Hinweis: ${svc.notes}`);
    }
    if (siblingNotes.length > 0) {
      roleLines.push(siblingNotes.join(' · '));
    }

    bodyRows.push([
      `${formatDateDe(svc.startsAt)}\n${formatTimeRangeDe(svc.startsAt, svc.endsAt)} Uhr`,
      `${svc.title}\n${svc.location}`,
      roleLines.join('\n'),
    ]);
  }

  autoTable(doc, {
    startY: 40,
    head: [['Datum & Uhrzeit', 'Gottesdienst & Ort', 'Eingeteilte Ministranten']],
    body: bodyRows,
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 3.5,
      textColor: [28, 25, 23],
      lineColor: [226, 218, 205],
      lineWidth: 0.2,
      valign: 'top',
    },
    headStyles: {
      fillColor: [107, 29, 47],
      textColor: [251, 249, 245],
      fontStyle: 'bold',
      fontSize: 9,
    },
    alternateRowStyles: {
      fillColor: [251, 249, 245],
    },
    columnStyles: {
      0: { cellWidth: 38 },
      1: { cellWidth: 52 },
      2: { cellWidth: 'auto' },
    },
    margin: { left: 14, right: 14, bottom: 18 },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(110, 101, 91);
      doc.text(
        `Erstellt am ${new Date().toLocaleDateString('de-DE')} · ${settings.parishName}`,
        14,
        287,
      );
      doc.text(`Seite ${data.pageNumber} / ${pageCount}`, 196, 287, { align: 'right' });
    },
  });

  if (includeStats) {
    const countMap = new Map<number, number>();
    for (const srv of servers) {
      if (srv.active) countMap.set(srv.id, 0);
    }
    for (const a of roster.assignments) {
      if (a.serverId !== null) {
        countMap.set(a.serverId, (countMap.get(a.serverId) ?? 0) + 1);
      }
    }

    const statRows = Array.from(countMap.entries())
      .map(([id, cnt]) => {
        const srv = serverMap.get(id);
        return [srv ? `${srv.firstName} ${srv.lastName}` : `#${id}`, String(cnt)];
      })
      .sort((a, b) => Number(b[1]) - Number(a[1]) || a[0].localeCompare(b[0], 'de'));

    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
    let startY = finalY + 10;
    if (startY > 240) {
      doc.addPage();
      startY = 20;
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(107, 29, 47);
    doc.text('Einsatzübersicht je Ministrant', 14, startY);

    autoTable(doc, {
      startY: startY + 4,
      head: [['Ministrant', 'Eingeteilte Dienste']],
      body: statRows,
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 2.5,
        textColor: [28, 25, 23],
        lineColor: [226, 218, 205],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [243, 239, 230],
        textColor: [28, 25, 23],
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 100 },
        1: { cellWidth: 40, halign: 'right' },
      },
      margin: { left: 14, right: 56, bottom: 18 },
    });
  }

  const safeSlug = roster.title
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

  doc.save(`${safeSlug || 'ministrantenplan'}.pdf`);
}
