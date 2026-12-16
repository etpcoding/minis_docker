export type UserRole = 'admin' | 'oberministrant';

export interface UserAccount {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export type CustomFieldType =
  | 'text'
  | 'number'
  | 'date'
  | 'boolean'
  | 'select'
  | 'email'
  | 'phone';

export interface CustomFieldDefinition {
  id: number;
  key: string;
  label: string;
  fieldType: CustomFieldType;
  options: string[];
  required: boolean;
  showInTable: boolean;
  sortOrder: number;
}

export interface LiturgicalRole {
  id: number;
  name: string;
  shortCode: string;
  description: string;
  sortOrder: number;
}

export interface SiblingGroup {
  id: number;
  familyName: string;
}

export interface Absence {
  id: number;
  serverId: number;
  startDate: string;
  endDate: string;
  reason: string;
}

export interface AltarServer {
  id: number;
  firstName: string;
  lastName: string;
  active: boolean;
  siblingGroupId: number | null;
  partnerServerId: number | null;
  icalToken: string;
  roleIds: number[];
  customValues: Record<string, string | number | boolean>;
  absences: Absence[];
  createdAt: string;
}

export interface ServiceRequirement {
  roleId: number;
  count: number;
}

export interface ChurchService {
  id: number;
  title: string;
  location: string;
  startsAt: string;
  endsAt: string;
  notes: string;
  requirements: ServiceRequirement[];
}

export type RosterStatus = 'draft' | 'published';

export interface Assignment {
  id: number;
  rosterId: number;
  serviceId: number;
  roleId: number;
  slotIndex: number;
  serverId: number | null;
  locked: boolean;
}

export interface Roster {
  id: number;
  title: string;
  startDate: string;
  endDate: string;
  status: RosterStatus;
  createdBy: string;
  createdAt: string;
  assignments: Assignment[];
}

export interface ParishSettings {
  parishName: string;
  parishSubtitle: string;
  defaultLocation: string;
  prioritizeSiblings: boolean;
  prioritizePartners: boolean;
  minRestDays: number;
}

export interface SchedulerOptions {
  title: string;
  startDate: string;
  endDate: string;
  serviceIds: number[];
  prioritizeSiblings: boolean;
  prioritizePartners: boolean;
  fairnessWeight: number;
  minRestDays: number;
  preserveLocked: boolean;
  existingRosterId?: number;
}

export interface RosterStats {
  totalSlots: number;
  filledSlots: number;
  openSlots: number;
  siblingPairings: number;
  partnerPairings: number;
  serverCounts: Array<{
    serverId: number;
    name: string;
    count: number;
  }>;
}

export interface BootstrapPayload {
  settings: ParishSettings;
  customFields: CustomFieldDefinition[];
  roles: LiturgicalRole[];
  siblingGroups: SiblingGroup[];
  servers: AltarServer[];
  services: ChurchService[];
  rosters: Roster[];
  users: UserAccount[];
}
