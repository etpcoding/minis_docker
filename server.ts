import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import {
  db,
  getBootstrapData,
  getRoles,
  getRosters,
  getServers,
  getServices,
  getSettings,
  getUsers,
  initDatabase,
} from './server/db.ts';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAdmin,
  requireAuth,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './server/auth.ts';
import { generateSchedule } from './server/scheduler.ts';
import { buildIndividualIcal } from './server/ical.ts';
import type {
  CustomFieldType,
  RosterStatus,
  SchedulerOptions,
  ServiceRequirement,
  UserRole,
} from './src/types.ts';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '2mb' }));

function slugifyFieldKey(label: string): string {
  const base = label
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return base || `feld_${crypto.randomBytes(3).toString('hex')}`;
}

// Health check for Docker Compose
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Auth status & optional current session verification
app.get('/api/auth/status', (req, res) => {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  const needsSetup = countRow.cnt === 0;

  let user = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    const payload = verifySessionToken(token);
    if (payload) {
      const row = db
        .prepare('SELECT id, username, display_name, role, created_at FROM users WHERE id = ?')
        .get(payload.uid) as
        | {
            id: number;
            username: string;
            display_name: string;
            role: UserRole;
            created_at: string;
          }
        | undefined;
      if (row) {
        user = {
          id: row.id,
          username: row.username,
          displayName: row.display_name,
          role: row.role,
          createdAt: row.created_at,
        };
      }
    }
  }

  res.json({ needsSetup, user });
});

// First-run atomic Admin claim
app.post('/api/auth/setup', (req, res) => {
  const { username, displayName, password } = req.body as {
    username?: string;
    displayName?: string;
    password?: string;
  };

  if (
    typeof username !== 'string' ||
    username.trim().length < 3 ||
    typeof displayName !== 'string' ||
    displayName.trim().length < 2 ||
    typeof password !== 'string' ||
    password.length < 6
  ) {
    res.status(400).json({
      error: 'Bitte Benutzername (mind. 3 Zeichen), Anzeigename und Passwort (mind. 6 Zeichen) angeben.',
    });
    return;
  }

  const normalizedUsername = username.trim().toLowerCase();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  try {
    const createdUser = db.transaction(() => {
      const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
      if (countRow.cnt > 0) {
        return null;
      }
      const info = db
        .prepare(
          'INSERT INTO users (username, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
        )
        .run(normalizedUsername, displayName.trim(), 'admin', passwordHash, now);
      return {
        id: Number(info.lastInsertRowid),
        username: normalizedUsername,
        displayName: displayName.trim(),
        role: 'admin' as UserRole,
        createdAt: now,
      };
    })();

    if (!createdUser) {
      res.status(409).json({ error: 'Ersteinrichtung wurde bereits abgeschlossen.' });
      return;
    }

    const token = signSessionToken(createdUser);
    res.status(201).json({ token, user: createdUser });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Fehler bei der Ersteinrichtung.' });
  }
});

// Login
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body as { username?: string; password?: string };
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Benutzername und Passwort erforderlich.' });
    return;
  }

  const row = db
    .prepare('SELECT id, username, display_name, role, password_hash, created_at FROM users WHERE username = ?')
    .get(username.trim().toLowerCase()) as
    | {
        id: number;
        username: string;
        display_name: string;
        role: UserRole;
        password_hash: string;
        created_at: string;
      }
    | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(401).json({ error: 'Benutzername oder Passwort ist ungültig.' });
    return;
  }

  const user = {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    createdAt: row.created_at,
  };
  const token = signSessionToken(user);
  res.json({ token, user });
});

// Public token-authenticated individualized iCal feed / download
app.get('/api/ical/:token.ics', (req, res) => {
  const tokenParam = String(req.params.token || '').trim();
  if (!/^[a-f0-9]{20,64}$/i.test(tokenParam)) {
    res.status(404).send('Kalender nicht gefunden.');
    return;
  }

  const allServers = getServers();
  const server = allServers.find((s) => s.icalToken === tokenParam);
  if (!server) {
    res.status(404).send('Kalender-Token ungültig.');
    return;
  }

  const rosterIdParam = req.query.rosterId ? Number(req.query.rosterId) : undefined;
  const icsContent = buildIndividualIcal({
    server,
    settings: getSettings(),
    rosters: getRosters(),
    services: getServices(),
    roles: getRoles(),
    allServers,
    rosterIdFilter: Number.isFinite(rosterIdParam) ? rosterIdParam : undefined,
  });

  const safeFile = `${server.firstName}_${server.lastName}`
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_');

  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', `attachment; filename="ministrantenplan_${safeFile}.ics"`);
  }
  res.send(icsContent);
});

// Bootstrap authenticated workspace state
app.get('/api/bootstrap', requireAuth, (_req, res) => {
  res.json(getBootstrapData());
});

// User Management (Admin only)
app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
  const { username, displayName, role, password } = req.body as {
    username?: string;
    displayName?: string;
    role?: UserRole;
    password?: string;
  };
  if (
    typeof username !== 'string' ||
    username.trim().length < 3 ||
    typeof displayName !== 'string' ||
    displayName.trim().length < 2 ||
    typeof password !== 'string' ||
    password.length < 6 ||
    (role !== 'admin' && role !== 'oberministrant')
  ) {
    res.status(400).json({ error: 'Ungültige Benutzerdaten (Passwort mindestens 6 Zeichen).' });
    return;
  }

  const normalized = username.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(normalized);
  if (exists) {
    res.status(409).json({ error: 'Benutzername existiert bereits.' });
    return;
  }

  const now = new Date().toISOString();
  const info = db
    .prepare(
      'INSERT INTO users (username, display_name, role, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .run(normalized, displayName.trim(), role, hashPassword(password), now);

  res.status(201).json({
    id: Number(info.lastInsertRowid),
    username: normalized,
    displayName: displayName.trim(),
    role,
    createdAt: now,
  });
});

app.patch('/api/users/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const { displayName, role, password } = req.body as {
    displayName?: string;
    role?: UserRole;
    password?: string;
  };
  const existing = db.prepare('SELECT id, role FROM users WHERE id = ?').get(id) as
    | { id: number; role: UserRole }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Benutzer nicht gefunden.' });
    return;
  }

  if (role && role !== 'admin' && role !== 'oberministrant') {
    res.status(400).json({ error: 'Ungültige Rolle.' });
    return;
  }

  if (existing.role === 'admin' && role === 'oberministrant') {
    const adminCount = (db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as { cnt: number }).cnt;
    if (adminCount <= 1) {
      res.status(400).json({ error: 'Der letzte Administrator kann nicht herabgestuft werden.' });
      return;
    }
  }

  if (typeof displayName === 'string' && displayName.trim().length >= 2) {
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName.trim(), id);
  }
  if (role) {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id);
  }
  if (typeof password === 'string' && password.length > 0) {
    if (password.length < 6) {
      res.status(400).json({ error: 'Passwort muss mindestens 6 Zeichen lang sein.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
  }

  res.json({ users: getUsers() });
});

app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  if (req.user?.id === id) {
    res.status(400).json({ error: 'Das aktuell angemeldete Konto kann nicht gelöscht werden.' });
    return;
  }
  const target = db.prepare('SELECT role FROM users WHERE id = ?').get(id) as
    | { role: UserRole }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Benutzer nicht gefunden.' });
    return;
  }
  if (target.role === 'admin') {
    const adminCount = (db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get() as { cnt: number }).cnt;
    if (adminCount <= 1) {
      res.status(400).json({ error: 'Der letzte Administrator kann nicht gelöscht werden.' });
      return;
    }
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Settings
app.put('/api/settings', requireAuth, (req, res) => {
  const {
    parishName,
    parishSubtitle,
    defaultLocation,
    prioritizeSiblings,
    prioritizePartners,
    minRestDays,
  } = req.body as {
    parishName?: string;
    parishSubtitle?: string;
    defaultLocation?: string;
    prioritizeSiblings?: boolean;
    prioritizePartners?: boolean;
    minRestDays?: number;
  };

  if (typeof parishName !== 'string' || parishName.trim().length === 0) {
    res.status(400).json({ error: 'Pfarreiname darf nicht leer sein.' });
    return;
  }

  db.prepare(`
    UPDATE settings
    SET parish_name = ?, parish_subtitle = ?, default_location = ?, prioritize_siblings = ?, prioritize_partners = ?, min_rest_days = ?
    WHERE id = 1
  `).run(
    parishName.trim(),
    typeof parishSubtitle === 'string' ? parishSubtitle.trim() : '',
    typeof defaultLocation === 'string' ? defaultLocation.trim() : '',
    prioritizeSiblings ? 1 : 0,
    prioritizePartners ? 1 : 0,
    Math.max(0, Math.min(30, Number(minRestDays) || 0)),
  );

  res.json(getSettings());
});

// Liturgical Roles
app.post('/api/roles', requireAuth, (req, res) => {
  const { name, shortCode, description } = req.body as {
    name?: string;
    shortCode?: string;
    description?: string;
  };
  if (typeof name !== 'string' || !name.trim() || typeof shortCode !== 'string' || !shortCode.trim()) {
    res.status(400).json({ error: 'Name und Kürzel sind erforderlich.' });
    return;
  }
  const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM roles').get() as { m: number }).m;
  const info = db
    .prepare('INSERT INTO roles (name, short_code, description, sort_order) VALUES (?, ?, ?, ?)')
    .run(name.trim(), shortCode.trim().toUpperCase().slice(0, 4), (description ?? '').trim(), maxOrder + 1);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

app.put('/api/roles/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { name, shortCode, description } = req.body as {
    name?: string;
    shortCode?: string;
    description?: string;
  };
  if (typeof name !== 'string' || !name.trim() || typeof shortCode !== 'string' || !shortCode.trim()) {
    res.status(400).json({ error: 'Name und Kürzel sind erforderlich.' });
    return;
  }
  db.prepare('UPDATE roles SET name = ?, short_code = ?, description = ? WHERE id = ?').run(
    name.trim(),
    shortCode.trim().toUpperCase().slice(0, 4),
    (description ?? '').trim(),
    id,
  );
  res.json({ ok: true });
});

app.delete('/api/roles/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM roles WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Configurable Custom Fields
const ALLOWED_FIELD_TYPES: CustomFieldType[] = [
  'text',
  'number',
  'date',
  'boolean',
  'select',
  'email',
  'phone',
];

app.post('/api/custom-fields', requireAuth, (req, res) => {
  const { label, fieldType, options, required, showInTable } = req.body as {
    label?: string;
    fieldType?: CustomFieldType;
    options?: string[];
    required?: boolean;
    showInTable?: boolean;
  };
  if (typeof label !== 'string' || !label.trim() || !fieldType || !ALLOWED_FIELD_TYPES.includes(fieldType)) {
    res.status(400).json({ error: 'Gültiger Feldname und Feldtyp erforderlich.' });
    return;
  }

  let key = slugifyFieldKey(label.trim());
  const existing = db.prepare('SELECT id FROM custom_fields WHERE key = ?').get(key);
  if (existing) {
    key = `${key}_${crypto.randomBytes(2).toString('hex')}`;
  }

  const maxOrder = (db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM custom_fields').get() as { m: number }).m;
  const cleanOptions = Array.isArray(options)
    ? options.map((o) => String(o).trim()).filter(Boolean)
    : [];

  const info = db
    .prepare(
      'INSERT INTO custom_fields (key, label, field_type, options_json, required, show_in_table, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .run(
      key,
      label.trim(),
      fieldType,
      JSON.stringify(cleanOptions),
      required ? 1 : 0,
      showInTable ? 1 : 0,
      maxOrder + 1,
    );

  res.status(201).json({ id: Number(info.lastInsertRowid), key });
});

app.put('/api/custom-fields/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { label, fieldType, options, required, showInTable, sortOrder } = req.body as {
    label?: string;
    fieldType?: CustomFieldType;
    options?: string[];
    required?: boolean;
    showInTable?: boolean;
    sortOrder?: number;
  };
  if (typeof label !== 'string' || !label.trim() || !fieldType || !ALLOWED_FIELD_TYPES.includes(fieldType)) {
    res.status(400).json({ error: 'Gültiger Feldname und Feldtyp erforderlich.' });
    return;
  }
  const cleanOptions = Array.isArray(options)
    ? options.map((o) => String(o).trim()).filter(Boolean)
    : [];

  db.prepare(
    'UPDATE custom_fields SET label = ?, field_type = ?, options_json = ?, required = ?, show_in_table = ?, sort_order = COALESCE(?, sort_order) WHERE id = ?',
  ).run(
    label.trim(),
    fieldType,
    JSON.stringify(cleanOptions),
    required ? 1 : 0,
    showInTable ? 1 : 0,
    typeof sortOrder === 'number' ? sortOrder : null,
    id,
  );
  res.json({ ok: true });
});

app.delete('/api/custom-fields/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM custom_fields WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Sibling Groups
app.post('/api/sibling-groups', requireAuth, (req, res) => {
  const { familyName } = req.body as { familyName?: string };
  if (typeof familyName !== 'string' || !familyName.trim()) {
    res.status(400).json({ error: 'Familienname erforderlich.' });
    return;
  }
  try {
    const info = db
      .prepare('INSERT INTO sibling_groups (family_name) VALUES (?)')
      .run(familyName.trim());
    res.status(201).json({ id: Number(info.lastInsertRowid), familyName: familyName.trim() });
  } catch {
    res.status(409).json({ error: 'Diese Geschwistergruppe existiert bereits.' });
  }
});

app.delete('/api/sibling-groups/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM sibling_groups WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Altar Servers (Ministranten)
app.post('/api/servers', requireAuth, (req, res) => {
  const {
    firstName,
    lastName,
    active,
    siblingGroupId,
    partnerServerId,
    roleIds,
    customValues,
  } = req.body as {
    firstName?: string;
    lastName?: string;
    active?: boolean;
    siblingGroupId?: number | null;
    partnerServerId?: number | null;
    roleIds?: number[];
    customValues?: Record<string, string | number | boolean>;
  };

  if (typeof firstName !== 'string' || !firstName.trim() || typeof lastName !== 'string' || !lastName.trim()) {
    res.status(400).json({ error: 'Vor- und Nachname sind erforderlich.' });
    return;
  }

  const token = crypto.randomBytes(18).toString('hex');
  const now = new Date().toISOString();
  const cleanRoleIds = Array.isArray(roleIds) ? roleIds.map(Number).filter(Number.isFinite) : [];
  const cleanCustom = customValues && typeof customValues === 'object' ? customValues : {};

  const newId = db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO servers (first_name, last_name, active, sibling_group_id, partner_server_id, ical_token, roles_json, custom_values_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        firstName.trim(),
        lastName.trim(),
        active === false ? 0 : 1,
        siblingGroupId || null,
        partnerServerId || null,
        token,
        JSON.stringify(cleanRoleIds),
        JSON.stringify(cleanCustom),
        now,
      );
    const id = Number(info.lastInsertRowid);

    // Keep team partner symmetric if chosen
    if (partnerServerId && partnerServerId !== id) {
      db.prepare('UPDATE servers SET partner_server_id = ? WHERE id = ?').run(id, partnerServerId);
    }
    return id;
  })();

  res.status(201).json({ id: newId });
});

app.put('/api/servers/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const {
    firstName,
    lastName,
    active,
    siblingGroupId,
    partnerServerId,
    roleIds,
    customValues,
  } = req.body as {
    firstName?: string;
    lastName?: string;
    active?: boolean;
    siblingGroupId?: number | null;
    partnerServerId?: number | null;
    roleIds?: number[];
    customValues?: Record<string, string | number | boolean>;
  };

  if (typeof firstName !== 'string' || !firstName.trim() || typeof lastName !== 'string' || !lastName.trim()) {
    res.status(400).json({ error: 'Vor- und Nachname sind erforderlich.' });
    return;
  }

  const cleanPartnerId = partnerServerId && partnerServerId !== id ? partnerServerId : null;
  const cleanRoleIds = Array.isArray(roleIds) ? roleIds.map(Number).filter(Number.isFinite) : [];
  const cleanCustom = customValues && typeof customValues === 'object' ? customValues : {};

  db.transaction(() => {
    const oldRow = db.prepare('SELECT partner_server_id FROM servers WHERE id = ?').get(id) as
      | { partner_server_id: number | null }
      | undefined;

    if (oldRow?.partner_server_id && oldRow.partner_server_id !== cleanPartnerId) {
      db.prepare('UPDATE servers SET partner_server_id = NULL WHERE id = ? AND partner_server_id = ?').run(
        oldRow.partner_server_id,
        id,
      );
    }

    db.prepare(
      `UPDATE servers
       SET first_name = ?, last_name = ?, active = ?, sibling_group_id = ?, partner_server_id = ?, roles_json = ?, custom_values_json = ?
       WHERE id = ?`,
    ).run(
      firstName.trim(),
      lastName.trim(),
      active === false ? 0 : 1,
      siblingGroupId || null,
      cleanPartnerId,
      JSON.stringify(cleanRoleIds),
      JSON.stringify(cleanCustom),
      id,
    );

    if (cleanPartnerId) {
      db.prepare('UPDATE servers SET partner_server_id = ? WHERE id = ?').run(id, cleanPartnerId);
    }
  })();

  res.json({ ok: true });
});

app.delete('/api/servers/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.transaction(() => {
    db.prepare('UPDATE servers SET partner_server_id = NULL WHERE partner_server_id = ?').run(id);
    db.prepare('DELETE FROM servers WHERE id = ?').run(id);
  })();
  res.json({ ok: true });
});

app.post('/api/servers/:id/regenerate-token', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const newToken = crypto.randomBytes(18).toString('hex');
  db.prepare('UPDATE servers SET ical_token = ? WHERE id = ?').run(newToken, id);
  res.json({ icalToken: newToken });
});

app.post('/api/servers/:id/absences', requireAuth, (req, res) => {
  const serverId = Number(req.params.id);
  const { startDate, endDate, reason } = req.body as {
    startDate?: string;
    endDate?: string;
    reason?: string;
  };
  if (typeof startDate !== 'string' || typeof endDate !== 'string' || !startDate || !endDate) {
    res.status(400).json({ error: 'Start- und Enddatum erforderlich.' });
    return;
  }
  const info = db
    .prepare('INSERT INTO absences (server_id, start_date, end_date, reason) VALUES (?, ?, ?, ?)')
    .run(serverId, startDate, endDate >= startDate ? endDate : startDate, (reason ?? '').trim());
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

app.delete('/api/absences/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM absences WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Church Services (Gottesdienste)
function addDaysToIsoLocal(isoDateTime: string, days: number): string {
  const [datePart, timePart = '10:00'] = isoDateTime.split('T');
  const d = new Date(`${datePart}T00:00:00`);
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}T${timePart}`;
}

app.post('/api/services', requireAuth, (req, res) => {
  const { title, location, startsAt, endsAt, notes, requirements, repeatWeeks } = req.body as {
    title?: string;
    location?: string;
    startsAt?: string;
    endsAt?: string;
    notes?: string;
    requirements?: ServiceRequirement[];
    repeatWeeks?: number;
  };

  if (
    typeof title !== 'string' ||
    !title.trim() ||
    typeof startsAt !== 'string' ||
    !startsAt ||
    typeof endsAt !== 'string' ||
    !endsAt
  ) {
    res.status(400).json({ error: 'Titel, Beginn und Ende des Gottesdienstes sind erforderlich.' });
    return;
  }

  const cleanReqs = Array.isArray(requirements)
    ? requirements
        .map((r) => ({ roleId: Number(r.roleId), count: Math.max(0, Math.min(20, Number(r.count) || 0)) }))
        .filter((r) => r.roleId > 0 && r.count > 0)
    : [];

  const weeks = Math.max(1, Math.min(24, Number(repeatWeeks) || 1));

  const createdIds = db.transaction(() => {
    const stmt = db.prepare(
      'INSERT INTO services (title, location, starts_at, ends_at, notes, requirements_json) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const ids: number[] = [];
    for (let i = 0; i < weeks; i++) {
      const sAt = i === 0 ? startsAt : addDaysToIsoLocal(startsAt, i * 7);
      const eAt = i === 0 ? endsAt : addDaysToIsoLocal(endsAt, i * 7);
      const info = stmt.run(
        title.trim(),
        (location ?? '').trim(),
        sAt,
        eAt,
        (notes ?? '').trim(),
        JSON.stringify(cleanReqs),
      );
      ids.push(Number(info.lastInsertRowid));
    }
    return ids;
  })();

  res.status(201).json({ ids: createdIds });
});

app.put('/api/services/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { title, location, startsAt, endsAt, notes, requirements } = req.body as {
    title?: string;
    location?: string;
    startsAt?: string;
    endsAt?: string;
    notes?: string;
    requirements?: ServiceRequirement[];
  };

  if (typeof title !== 'string' || !title.trim() || !startsAt || !endsAt) {
    res.status(400).json({ error: 'Titel, Beginn und Ende sind erforderlich.' });
    return;
  }

  const cleanReqs = Array.isArray(requirements)
    ? requirements
        .map((r) => ({ roleId: Number(r.roleId), count: Math.max(0, Math.min(20, Number(r.count) || 0)) }))
        .filter((r) => r.roleId > 0 && r.count > 0)
    : [];

  db.prepare(
    'UPDATE services SET title = ?, location = ?, starts_at = ?, ends_at = ?, notes = ?, requirements_json = ? WHERE id = ?',
  ).run(
    title.trim(),
    (location ?? '').trim(),
    startsAt,
    endsAt,
    (notes ?? '').trim(),
    JSON.stringify(cleanReqs),
    id,
  );
  res.json({ ok: true });
});

app.delete('/api/services/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM services WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Rosters & Auto-Scheduler
app.post('/api/rosters/generate', requireAuth, (req: AuthenticatedRequest, res) => {
  const options = req.body as SchedulerOptions;
  if (
    typeof options.title !== 'string' ||
    !options.title.trim() ||
    typeof options.startDate !== 'string' ||
    typeof options.endDate !== 'string'
  ) {
    res.status(400).json({ error: 'Titel sowie Start- und Enddatum sind erforderlich.' });
    return;
  }

  const services = getServices();
  const servers = getServers();
  const existingRosters = getRosters();
  const existingRoster = options.existingRosterId
    ? existingRosters.find((r) => r.id === options.existingRosterId)
    : undefined;

  const { slots, stats } = generateSchedule(
    services,
    servers,
    options,
    existingRoster?.assignments ?? [],
  );

  if (slots.length === 0) {
    res.status(400).json({
      error: 'Im gewählten Zeitraum wurden keine Gottesdienste mit Rollenbedarf gefunden.',
    });
    return;
  }

  const now = new Date().toISOString();
  const creator = req.user?.displayName || 'Oberministrant';

  const rosterId = db.transaction(() => {
    let targetId = existingRoster?.id;
    if (targetId) {
      db.prepare('UPDATE rosters SET title = ?, start_date = ?, end_date = ? WHERE id = ?').run(
        options.title.trim(),
        options.startDate,
        options.endDate,
        targetId,
      );
      db.prepare('DELETE FROM assignments WHERE roster_id = ?').run(targetId);
    } else {
      const info = db
        .prepare(
          'INSERT INTO rosters (title, start_date, end_date, status, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(
          options.title.trim(),
          options.startDate,
          options.endDate,
          'draft',
          creator,
          now,
        );
      targetId = Number(info.lastInsertRowid);
    }

    const insertAssign = db.prepare(
      'INSERT INTO assignments (roster_id, service_id, role_id, slot_index, server_id, locked) VALUES (?, ?, ?, ?, ?, ?)',
    );
    for (const s of slots) {
      insertAssign.run(targetId, s.serviceId, s.roleId, s.slotIndex, s.serverId, s.locked ? 1 : 0);
    }
    return targetId;
  })();

  const updatedRoster = getRosters().find((r) => r.id === rosterId);
  res.status(201).json({ roster: updatedRoster, stats });
});

app.patch('/api/rosters/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { title, status } = req.body as { title?: string; status?: RosterStatus };
  if (typeof title === 'string' && title.trim()) {
    db.prepare('UPDATE rosters SET title = ? WHERE id = ?').run(title.trim(), id);
  }
  if (status === 'draft' || status === 'published') {
    db.prepare('UPDATE rosters SET status = ? WHERE id = ?').run(status, id);
  }
  res.json({ ok: true });
});

app.delete('/api/rosters/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM rosters WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.patch('/api/assignments/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { serverId, locked } = req.body as { serverId?: number | null; locked?: boolean };
  const row = db.prepare('SELECT id, server_id, locked FROM assignments WHERE id = ?').get(id) as
    | { id: number; server_id: number | null; locked: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Einteilung nicht gefunden.' });
    return;
  }

  const nextServerId = serverId === undefined ? row.server_id : serverId;
  const nextLocked = locked === undefined ? Boolean(row.locked) : locked;

  db.prepare('UPDATE assignments SET server_id = ?, locked = ? WHERE id = ?').run(
    nextServerId,
    nextLocked ? 1 : 0,
    id,
  );
  res.json({ ok: true });
});

app.post('/api/assignments/swap', requireAuth, (req, res) => {
  const { assignmentAId, assignmentBId } = req.body as {
    assignmentAId?: number;
    assignmentBId?: number;
  };
  const a = db.prepare('SELECT id, server_id FROM assignments WHERE id = ?').get(Number(assignmentAId)) as
    | { id: number; server_id: number | null }
    | undefined;
  const b = db.prepare('SELECT id, server_id FROM assignments WHERE id = ?').get(Number(assignmentBId)) as
    | { id: number; server_id: number | null }
    | undefined;

  if (!a || !b) {
    res.status(404).json({ error: 'Zuweisungen zum Tauschen nicht gefunden.' });
    return;
  }

  db.transaction(() => {
    db.prepare('UPDATE assignments SET server_id = ?, locked = 1 WHERE id = ?').run(b.server_id, a.id);
    db.prepare('UPDATE assignments SET server_id = ?, locked = 1 WHERE id = ?').run(a.server_id, b.id);
  })();

  res.json({ ok: true });
});

// Vite dev middleware or static dist serving
async function startServer(): Promise<void> {
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';

    if (hmrDisabled) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptDeps() {},
    acceptExports() {},
    prune() {},
    dispose() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/')) {
        next();
        return;
      }
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Ministrantenamt Server läuft auf http://0.0.0.0:${PORT}`);
  });
}

void startServer();
