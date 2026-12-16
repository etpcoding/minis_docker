import type {
  BootstrapPayload,
  CustomFieldType,
  ParishSettings,
  Roster,
  RosterStats,
  RosterStatus,
  SchedulerOptions,
  ServiceRequirement,
  UserAccount,
  UserRole,
} from '../types.ts';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const errMsg =
      typeof data === 'object' && data !== null && 'error' in data
        ? String((data as { error: unknown }).error)
        : `Anfrage fehlgeschlagen (${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export async function fetchAuthStatus(): Promise<{
  needsSetup: boolean;
  user: UserAccount | null;
}> {
  return request('/api/auth/status');
}

export async function setupAdminAccount(payload: {
  username: string;
  displayName: string;
  password: string;
}): Promise<{ token: string; user: UserAccount }> {
  return request('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginAccount(payload: {
  username: string;
  password: string;
}): Promise<{ token: string; user: UserAccount }> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  return request('/api/bootstrap');
}

export async function updateSettings(payload: ParishSettings): Promise<ParishSettings> {
  return request('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function createUser(payload: {
  username: string;
  displayName: string;
  role: UserRole;
  password: string;
}): Promise<UserAccount> {
  return request('/api/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateUser(
  id: number,
  payload: { displayName?: string; role?: UserRole; password?: string },
): Promise<{ users: UserAccount[] }> {
  return request(`/api/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteUser(id: number): Promise<void> {
  await request(`/api/users/${id}`, { method: 'DELETE' });
}

export async function createCustomField(payload: {
  label: string;
  fieldType: CustomFieldType;
  options: string[];
  required: boolean;
  showInTable: boolean;
}): Promise<{ id: number; key: string }> {
  return request('/api/custom-fields', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateCustomField(
  id: number,
  payload: {
    label: string;
    fieldType: CustomFieldType;
    options: string[];
    required: boolean;
    showInTable: boolean;
    sortOrder?: number;
  },
): Promise<void> {
  await request(`/api/custom-fields/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteCustomField(id: number): Promise<void> {
  await request(`/api/custom-fields/${id}`, { method: 'DELETE' });
}

export async function createRole(payload: {
  name: string;
  shortCode: string;
  description: string;
}): Promise<{ id: number }> {
  return request('/api/roles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateRole(
  id: number,
  payload: { name: string; shortCode: string; description: string },
): Promise<void> {
  await request(`/api/roles/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteRole(id: number): Promise<void> {
  await request(`/api/roles/${id}`, { method: 'DELETE' });
}

export async function createSiblingGroup(familyName: string): Promise<{
  id: number;
  familyName: string;
}> {
  return request('/api/sibling-groups', {
    method: 'POST',
    body: JSON.stringify({ familyName }),
  });
}

export async function deleteSiblingGroup(id: number): Promise<void> {
  await request(`/api/sibling-groups/${id}`, { method: 'DELETE' });
}

export async function createServer(payload: {
  firstName: string;
  lastName: string;
  active: boolean;
  siblingGroupId: number | null;
  partnerServerId: number | null;
  roleIds: number[];
  customValues: Record<string, string | number | boolean>;
}): Promise<{ id: number }> {
  return request('/api/servers', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateServer(
  id: number,
  payload: {
    firstName: string;
    lastName: string;
    active: boolean;
    siblingGroupId: number | null;
    partnerServerId: number | null;
    roleIds: number[];
    customValues: Record<string, string | number | boolean>;
  },
): Promise<void> {
  await request(`/api/servers/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteServer(id: number): Promise<void> {
  await request(`/api/servers/${id}`, { method: 'DELETE' });
}

export async function regenerateIcalToken(serverId: number): Promise<{ icalToken: string }> {
  return request(`/api/servers/${serverId}/regenerate-token`, { method: 'POST' });
}

export async function addAbsence(
  serverId: number,
  payload: { startDate: string; endDate: string; reason: string },
): Promise<{ id: number }> {
  return request(`/api/servers/${serverId}/absences`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteAbsence(id: number): Promise<void> {
  await request(`/api/absences/${id}`, { method: 'DELETE' });
}

export async function createService(payload: {
  title: string;
  location: string;
  startsAt: string;
  endsAt: string;
  notes: string;
  requirements: ServiceRequirement[];
  repeatWeeks?: number;
}): Promise<{ ids: number[] }> {
  return request('/api/services', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateService(
  id: number,
  payload: {
    title: string;
    location: string;
    startsAt: string;
    endsAt: string;
    notes: string;
    requirements: ServiceRequirement[];
  },
): Promise<void> {
  await request(`/api/services/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteService(id: number): Promise<void> {
  await request(`/api/services/${id}`, { method: 'DELETE' });
}

export async function generateRoster(
  options: SchedulerOptions,
): Promise<{ roster: Roster; stats: RosterStats }> {
  return request('/api/rosters/generate', {
    method: 'POST',
    body: JSON.stringify(options),
  });
}

export async function updateRoster(
  id: number,
  payload: { title?: string; status?: RosterStatus },
): Promise<void> {
  await request(`/api/rosters/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteRoster(id: number): Promise<void> {
  await request(`/api/rosters/${id}`, { method: 'DELETE' });
}

export async function updateAssignment(
  id: number,
  payload: { serverId?: number | null; locked?: boolean },
): Promise<void> {
  await request(`/api/assignments/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function swapAssignments(
  assignmentAId: number,
  assignmentBId: number,
): Promise<void> {
  await request('/api/assignments/swap', {
    method: 'POST',
    body: JSON.stringify({ assignmentAId, assignmentBId }),
  });
}
