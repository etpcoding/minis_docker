import type {
  AltarServer,
  Assignment,
  ChurchService,
  RosterStats,
  SchedulerOptions,
} from '../src/types.ts';

interface SlotCandidate {
  serviceId: number;
  roleId: number;
  slotIndex: number;
  locked: boolean;
  serverId: number | null;
}

function toDatePart(isoDateTime: string): string {
  return isoDateTime.slice(0, 10);
}

function daysBetween(aIso: string, bIso: string): number {
  const a = new Date(`${toDatePart(aIso)}T00:00:00`).getTime();
  const b = new Date(`${toDatePart(bIso)}T00:00:00`).getTime();
  return Math.abs(Math.round((a - b) / (1000 * 60 * 60 * 24)));
}

function minutesBetween(aIso: string, bIso: string): number {
  const a = new Date(aIso).getTime();
  const b = new Date(bIso).getTime();
  return Math.abs(Math.round((a - b) / (1000 * 60)));
}

function isServerAbsent(server: AltarServer, serviceStartsAt: string): boolean {
  const dateStr = toDatePart(serviceStartsAt);
  return server.absences.some((ab) => dateStr >= ab.startDate && dateStr <= ab.endDate);
}

export function computeRosterStats(
  assignments: Assignment[],
  servers: AltarServer[],
): RosterStats {
  const serverMap = new Map(servers.map((s) => [s.id, s]));
  const byService = new Map<number, AltarServer[]>();
  const countMap = new Map<number, number>();

  for (const s of servers) {
    if (s.active) countMap.set(s.id, 0);
  }

  let filledSlots = 0;
  for (const a of assignments) {
    if (a.serverId !== null) {
      filledSlots += 1;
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

  for (const assignedServers of byService.values()) {
    const groupCounts = new Map<number, number>();
    const assignedIds = new Set(assignedServers.map((s) => s.id));
    for (const s of assignedServers) {
      if (s.siblingGroupId !== null) {
        groupCounts.set(s.siblingGroupId, (groupCounts.get(s.siblingGroupId) ?? 0) + 1);
      }
      if (s.partnerServerId !== null && s.id < s.partnerServerId && assignedIds.has(s.partnerServerId)) {
        partnerPairings += 1;
      }
    }
    for (const gCount of groupCounts.values()) {
      if (gCount >= 2) {
        siblingPairings += 1;
      }
    }
  }

  const serverCounts = Array.from(countMap.entries())
    .map(([serverId, count]) => {
      const srv = serverMap.get(serverId);
      return {
        serverId,
        name: srv ? `${srv.firstName} ${srv.lastName}` : `Ministrant #${serverId}`,
        count,
      };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'de'));

  return {
    totalSlots: assignments.length,
    filledSlots,
    openSlots: assignments.length - filledSlots,
    siblingPairings,
    partnerPairings,
    serverCounts,
  };
}

export function generateSchedule(
  services: ChurchService[],
  servers: AltarServer[],
  options: SchedulerOptions,
  existingAssignments: Assignment[] = [],
): { slots: SlotCandidate[]; stats: RosterStats } {
  const activeServers = servers.filter((s) => s.active);
  const serverMap = new Map(activeServers.map((s) => [s.id, s]));

  const selectedServiceSet = new Set(options.serviceIds);
  const targetServices = services
    .filter((svc) => {
      if (selectedServiceSet.size > 0 && !selectedServiceSet.has(svc.id)) return false;
      const dateStr = toDatePart(svc.startsAt);
      return dateStr >= options.startDate && dateStr <= options.endDate;
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  // Build locked slot lookup if preserving locked assignments
  const lockedMap = new Map<string, number | null>();
  if (options.preserveLocked) {
    for (const a of existingAssignments) {
      if (a.locked) {
        lockedMap.set(`${a.serviceId}:${a.roleId}:${a.slotIndex}`, a.serverId);
      }
    }
  }

  const counts = new Map<number, number>();
  const assignedServicesByServer = new Map<number, ChurchService[]>();
  const assignedServersInService = new Map<number, Set<number>>();

  for (const s of activeServers) {
    counts.set(s.id, 0);
    assignedServicesByServer.set(s.id, []);
  }

  const slots: SlotCandidate[] = [];

  for (const svc of targetServices) {
    const svcAssigned = new Set<number>();
    assignedServersInService.set(svc.id, svcAssigned);

    for (const req of svc.requirements) {
      for (let i = 0; i < req.count; i++) {
        const key = `${svc.id}:${req.roleId}:${i}`;
        const lockedServerId = lockedMap.has(key) ? (lockedMap.get(key) ?? null) : null;
        const isLocked = lockedMap.has(key);

        slots.push({
          serviceId: svc.id,
          roleId: req.roleId,
          slotIndex: i,
          locked: isLocked,
          serverId: lockedServerId,
        });

        if (isLocked && lockedServerId !== null && serverMap.has(lockedServerId)) {
          svcAssigned.add(lockedServerId);
          counts.set(lockedServerId, (counts.get(lockedServerId) ?? 0) + 1);
          assignedServicesByServer.get(lockedServerId)?.push(svc);
        }
      }
    }
  }

  const isEligible = (server: AltarServer, svc: ChurchService, roleId: number): boolean => {
    if (!server.roleIds.includes(roleId)) return false;
    if (assignedServersInService.get(svc.id)?.has(server.id)) return false;
    if (isServerAbsent(server, svc.startsAt)) return false;

    // Prevent overlapping assignments within 150 minutes
    const prior = assignedServicesByServer.get(server.id) ?? [];
    for (const other of prior) {
      if (minutesBetween(other.startsAt, svc.startsAt) < 150) {
        return false;
      }
    }
    return true;
  };

  // Process service by service in chronological order
  for (const svc of targetServices) {
    const svcSlots = slots.filter((s) => s.serviceId === svc.id && !s.locked);
    const svcAssigned = assignedServersInService.get(svc.id)!;

    // Prioritize rarer roles first inside the same service (fewer eligible candidates -> schedule first)
    const slotsWithRarity = svcSlots
      .map((slot) => ({
        slot,
        eligibleCount: activeServers.filter((srv) => isEligible(srv, svc, slot.roleId)).length,
      }))
      .sort((a, b) => a.eligibleCount - b.eligibleCount);

    for (let idx = 0; idx < slotsWithRarity.length; idx++) {
      const { slot } = slotsWithRarity[idx];
      const remainingOpenRoleIds = slotsWithRarity
        .slice(idx + 1)
        .map((item) => item.slot.roleId);

      const candidates = activeServers.filter((srv) => isEligible(srv, svc, slot.roleId));
      if (candidates.length === 0) {
        slot.serverId = null;
        continue;
      }

      const scored = candidates.map((candidate) => {
        let score = 0;

        // 1. Fairness: strongly prefer servers with fewer total assignments so far
        const currentCount = counts.get(candidate.id) ?? 0;
        score -= currentCount * options.fairnessWeight * 12;

        // 2. Rest days & same-day spacing
        const prior = assignedServicesByServer.get(candidate.id) ?? [];
        const dateStr = toDatePart(svc.startsAt);
        let minDiff = 999;
        for (const p of prior) {
          if (toDatePart(p.startsAt) === dateStr) {
            score -= 140;
          }
          const diff = daysBetween(p.startsAt, svc.startsAt);
          if (diff < minDiff) minDiff = diff;
        }
        if (minDiff > 0 && minDiff < options.minRestDays) {
          score -= (options.minRestDays - minDiff) * 18;
        }

        // 3. Sibling coupling (family co-scheduling)
        if (options.prioritizeSiblings && candidate.siblingGroupId !== null) {
          let siblingAlreadyInService = false;
          for (const assignedId of svcAssigned) {
            const other = serverMap.get(assignedId);
            if (other && other.siblingGroupId === candidate.siblingGroupId) {
              siblingAlreadyInService = true;
              break;
            }
          }
          if (siblingAlreadyInService) {
            score += 95;
          } else if (remainingOpenRoleIds.length > 0) {
            // Look ahead: can a sibling fill one of the remaining open slots in this same service?
            const hasEligibleSiblingForRemainingSlot = activeServers.some(
              (other) =>
                other.id !== candidate.id &&
                other.siblingGroupId === candidate.siblingGroupId &&
                remainingOpenRoleIds.some((rId) => isEligible(other, svc, rId)),
            );
            if (hasEligibleSiblingForRemainingSlot) {
              score += 55;
            }
          }
        }

        // 4. Fixed team-pair coupling
        if (options.prioritizePartners && candidate.partnerServerId !== null) {
          if (svcAssigned.has(candidate.partnerServerId)) {
            score += 85;
          } else if (remainingOpenRoleIds.length > 0) {
            const partner = serverMap.get(candidate.partnerServerId);
            if (
              partner &&
              remainingOpenRoleIds.some((rId) => isEligible(partner, svc, rId))
            ) {
              score += 48;
            }
          }
        }

        // 5. Specialist preservation: slight bonus for servers with fewer roles so generalists stay flexible
        score -= candidate.roleIds.length * 1.5;

        // Deterministic rotation tie-breaker
        const tieBreaker = ((candidate.id * 31 + svc.id * 17 + slot.roleId * 13) % 100) / 1000;
        score += tieBreaker;

        return { candidate, score };
      });

      scored.sort((a, b) => b.score - a.score);
      const winner = scored[0].candidate;
      slot.serverId = winner.id;
      svcAssigned.add(winner.id);
      counts.set(winner.id, (counts.get(winner.id) ?? 0) + 1);
      assignedServicesByServer.get(winner.id)?.push(svc);
    }
  }

  const pseudoAssignments: Assignment[] = slots.map((s, idx) => ({
    id: idx + 1,
    rosterId: options.existingRosterId ?? 0,
    serviceId: s.serviceId,
    roleId: s.roleId,
    slotIndex: s.slotIndex,
    serverId: s.serverId,
    locked: s.locked,
  }));

  const stats = computeRosterStats(pseudoAssignments, activeServers);
  return { slots, stats };
}
