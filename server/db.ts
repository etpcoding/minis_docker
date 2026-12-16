import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  Absence,
  AltarServer,
  Assignment,
  BootstrapPayload,
  ChurchService,
  CustomFieldDefinition,
  LiturgicalRole,
  ParishSettings,
  Roster,
  SiblingGroup,
  UserAccount,
} from '../src/types.ts';

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');

fs.mkdirSync(dataDir, { recursive: true });

export const dbPath = path.join(dataDir, 'ministranten.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'oberministrant',
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      parish_name TEXT NOT NULL,
      parish_subtitle TEXT NOT NULL,
      default_location TEXT NOT NULL,
      prioritize_siblings INTEGER NOT NULL DEFAULT 1,
      prioritize_partners INTEGER NOT NULL DEFAULT 1,
      min_rest_days INTEGER NOT NULL DEFAULT 3
    );

    CREATE TABLE IF NOT EXISTS custom_fields (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      field_type TEXT NOT NULL,
      options_json TEXT NOT NULL DEFAULT '[]',
      required INTEGER NOT NULL DEFAULT 0,
      show_in_table INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      short_code TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sibling_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      family_name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS servers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      sibling_group_id INTEGER REFERENCES sibling_groups(id) ON DELETE SET NULL,
      partner_server_id INTEGER REFERENCES servers(id) ON DELETE SET NULL,
      ical_token TEXT NOT NULL UNIQUE,
      roles_json TEXT NOT NULL DEFAULT '[]',
      custom_values_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS absences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      server_id INTEGER NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      location TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      requirements_json TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS rosters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      roster_id INTEGER NOT NULL REFERENCES rosters(id) ON DELETE CASCADE,
      service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
      role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      slot_index INTEGER NOT NULL,
      server_id INTEGER REFERENCES servers(id) ON DELETE SET NULL,
      locked INTEGER NOT NULL DEFAULT 0
    );
  `);

  seedInitialData();
}

function generateIcalToken(): string {
  return crypto.randomBytes(18).toString('hex');
}

function getNextSundays(count: number): string[] {
  const result: string[] = [];
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const daysUntilSunday = (7 - d.getDay()) % 7 || 7;
  d.setDate(d.getDate() + daysUntilSunday);
  for (let i = 0; i < count; i++) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    result.push(`${year}-${month}-${day}`);
    d.setDate(d.getDate() + 7);
  }
  return result;
}

function seedInitialData(): void {
  const settingsRow = db.prepare('SELECT id FROM settings WHERE id = 1').get();
  if (settingsRow) {
    return;
  }

  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO settings (id, parish_name, parish_subtitle, default_location, prioritize_siblings, prioritize_partners, min_rest_days)
      VALUES (1, ?, ?, ?, 1, 1, 3)
    `).run('Pfarrei St. Laurentius', 'Katholische Kirchengemeinde', 'Pfarrkirche St. Laurentius');

    const insertRole = db.prepare(`
      INSERT INTO roles (name, short_code, description, sort_order) VALUES (?, ?, ?, ?)
    `);
    const krId = Number(insertRole.run('Kreuzträger', 'KR', 'Führt die Prozession mit dem Vortragekreuz an', 1).lastInsertRowid);
    const leId = Number(insertRole.run('Leuchter', 'LE', 'Trägt die Altarleuchter bei Einzug und Evangelium', 2).lastInsertRowid);
    const alId = Number(insertRole.run('Altar & Gaben', 'AL', 'Hilft bei Gabenbereitung und Händewaschung', 3).lastInsertRowid);
    const wrId = Number(insertRole.run('Weihrauch', 'WR', 'Bedient Thuribulum und Schiffchen an Festtagen', 4).lastInsertRowid);

    const insertField = db.prepare(`
      INSERT INTO custom_fields (key, label, field_type, options_json, required, show_in_table, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertField.run(
      'gewandgroesse',
      'Gewandgröße',
      'select',
      JSON.stringify(['134/140', '146/152', '158/164', 'S', 'M', 'L']),
      0,
      1,
      1,
    );
    insertField.run('eltern_telefon', 'Notfalltelefon Eltern', 'phone', '[]', 0, 1, 2);
    insertField.run('eintrittsjahr', 'Eintrittsjahr', 'number', '[]', 0, 1, 3);
    insertField.run('foto_erlaubnis', 'Foto-Einverständnis', 'boolean', '[]', 0, 0, 4);

    const insertGroup = db.prepare('INSERT INTO sibling_groups (family_name) VALUES (?)');
    const famWeber = Number(insertGroup.run('Familie Weber').lastInsertRowid);
    const famBauer = Number(insertGroup.run('Familie Bauer').lastInsertRowid);

    const insertServer = db.prepare(`
      INSERT INTO servers (first_name, last_name, active, sibling_group_id, partner_server_id, ical_token, roles_json, custom_values_json, created_at)
      VALUES (?, ?, 1, ?, NULL, ?, ?, ?, ?)
    `);

    const lukasId = Number(
      insertServer.run(
        'Lukas',
        'Weber',
        famWeber,
        generateIcalToken(),
        JSON.stringify([krId, leId, alId, wrId]),
        JSON.stringify({ gewandgroesse: 'M', eltern_telefon: '0171 4829104', eintrittsjahr: 2021, foto_erlaubnis: true }),
        now,
      ).lastInsertRowid,
    );
    const hannahId = Number(
      insertServer.run(
        'Hannah',
        'Weber',
        famWeber,
        generateIcalToken(),
        JSON.stringify([leId, alId]),
        JSON.stringify({ gewandgroesse: '146/152', eltern_telefon: '0171 4829104', eintrittsjahr: 2024, foto_erlaubnis: true }),
        now,
      ).lastInsertRowid,
    );
    const jonasId = Number(
      insertServer.run(
        'Jonas',
        'Bauer',
        famBauer,
        generateIcalToken(),
        JSON.stringify([krId, leId, alId]),
        JSON.stringify({ gewandgroesse: '158/164', eltern_telefon: '0176 9920144', eintrittsjahr: 2022, foto_erlaubnis: true }),
        now,
      ).lastInsertRowid,
    );
    const claraId = Number(
      insertServer.run(
        'Clara',
        'Bauer',
        famBauer,
        generateIcalToken(),
        JSON.stringify([leId, alId]),
        JSON.stringify({ gewandgroesse: '134/140', eltern_telefon: '0176 9920144', eintrittsjahr: 2025, foto_erlaubnis: false }),
        now,
      ).lastInsertRowid,
    );
    const maximilianId = Number(
      insertServer.run(
        'Maximilian',
        'Hofmann',
        null,
        generateIcalToken(),
        JSON.stringify([krId, leId, alId, wrId]),
        JSON.stringify({ gewandgroesse: 'L', eltern_telefon: '0151 7742319', eintrittsjahr: 2020, foto_erlaubnis: true }),
        now,
      ).lastInsertRowid,
    );
    const sophieId = Number(
      insertServer.run(
        'Sophie',
        'Keller',
        null,
        generateIcalToken(),
        JSON.stringify([leId, alId, wrId]),
        JSON.stringify({ gewandgroesse: 'S', eltern_telefon: '0160 3319482', eintrittsjahr: 2022, foto_erlaubnis: true }),
        now,
      ).lastInsertRowid,
    );

    // Pair Lukas & Maximilian as an example fixed team pair, and Sophie & Clara as a mentorship pair
    db.prepare('UPDATE servers SET partner_server_id = ? WHERE id = ?').run(maximilianId, lukasId);
    db.prepare('UPDATE servers SET partner_server_id = ? WHERE id = ?').run(lukasId, maximilianId);

    const sundays = getNextSundays(4);
    const insertService = db.prepare(`
      INSERT INTO services (title, location, starts_at, ends_at, notes, requirements_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    sundays.forEach((dateStr, idx) => {
      const isFestive = idx === 0;
      const reqs = isFestive
        ? [
            { roleId: krId, count: 1 },
            { roleId: leId, count: 2 },
            { roleId: alId, count: 1 },
            { roleId: wrId, count: 1 },
          ]
        : [
            { roleId: krId, count: 1 },
            { roleId: leId, count: 2 },
            { roleId: alId, count: 1 },
          ];
      insertService.run(
        isFestive ? 'Festliches Hochamt' : 'Sonntags-Hochamt',
        'Pfarrkirche St. Laurentius',
        `${dateStr}T10:30`,
        `${dateStr}T11:45`,
        isFestive ? 'Treffpunkt 15 Minuten vorher in der Sakristei' : '',
        JSON.stringify(reqs),
      );

      // Add a Saturday evening Vorabendmesse for the first two weeks
      if (idx < 2) {
        const sat = new Date(`${dateStr}T00:00:00`);
        sat.setDate(sat.getDate() - 1);
        const satStr = `${sat.getFullYear()}-${String(sat.getMonth() + 1).padStart(2, '0')}-${String(sat.getDate()).padStart(2, '0')}`;
        insertService.run(
          'Vorabendmesse',
          'Filialkirche Mariä Himmelfahrt',
          `${satStr}T18:00`,
          `${satStr}T19:00`,
          '',
          JSON.stringify([
            { roleId: leId, count: 2 },
            { roleId: alId, count: 1 },
          ]),
        );
      }
    });

    // Add one sample absence for Sophie on the 3rd Sunday
    if (sundays[2]) {
      db.prepare('INSERT INTO absences (server_id, start_date, end_date, reason) VALUES (?, ?, ?, ?)').run(
        sophieId,
        sundays[2],
        sundays[2],
        'Familienfeier',
      );
    }
    void hannahId;
    void jonasId;
    void claraId;
  });

  tx();
}

export function getSettings(): ParishSettings {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get() as {
    parish_name: string;
    parish_subtitle: string;
    default_location: string;
    prioritize_siblings: number;
    prioritize_partners: number;
    min_rest_days: number;
  };
  return {
    parishName: row.parish_name,
    parishSubtitle: row.parish_subtitle,
    defaultLocation: row.default_location,
    prioritizeSiblings: Boolean(row.prioritize_siblings),
    prioritizePartners: Boolean(row.prioritize_partners),
    minRestDays: row.min_rest_days,
  };
}

export function getCustomFields(): CustomFieldDefinition[] {
  const rows = db
    .prepare('SELECT * FROM custom_fields ORDER BY sort_order ASC, id ASC')
    .all() as Array<{
    id: number;
    key: string;
    label: string;
    field_type: CustomFieldDefinition['fieldType'];
    options_json: string;
    required: number;
    show_in_table: number;
    sort_order: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    key: r.key,
    label: r.label,
    fieldType: r.field_type,
    options: JSON.parse(r.options_json) as string[],
    required: Boolean(r.required),
    showInTable: Boolean(r.show_in_table),
    sortOrder: r.sort_order,
  }));
}

export function getRoles(): LiturgicalRole[] {
  const rows = db
    .prepare('SELECT * FROM roles ORDER BY sort_order ASC, id ASC')
    .all() as Array<{
    id: number;
    name: string;
    short_code: string;
    description: string;
    sort_order: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    shortCode: r.short_code,
    description: r.description,
    sortOrder: r.sort_order,
  }));
}

export function getSiblingGroups(): SiblingGroup[] {
  const rows = db
    .prepare('SELECT * FROM sibling_groups ORDER BY family_name ASC')
    .all() as Array<{ id: number; family_name: string }>;
  return rows.map((r) => ({ id: r.id, familyName: r.family_name }));
}

export function getServers(): AltarServer[] {
  const serverRows = db
    .prepare('SELECT * FROM servers ORDER BY last_name ASC, first_name ASC')
    .all() as Array<{
    id: number;
    first_name: string;
    last_name: string;
    active: number;
    sibling_group_id: number | null;
    partner_server_id: number | null;
    ical_token: string;
    roles_json: string;
    custom_values_json: string;
    created_at: string;
  }>;

  const absenceRows = db
    .prepare('SELECT * FROM absences ORDER BY start_date ASC')
    .all() as Array<{
    id: number;
    server_id: number;
    start_date: string;
    end_date: string;
    reason: string;
  }>;

  const absenceMap = new Map<number, Absence[]>();
  for (const a of absenceRows) {
    const list = absenceMap.get(a.server_id) ?? [];
    list.push({
      id: a.id,
      serverId: a.server_id,
      startDate: a.start_date,
      endDate: a.end_date,
      reason: a.reason,
    });
    absenceMap.set(a.server_id, list);
  }

  return serverRows.map((s) => ({
    id: s.id,
    firstName: s.first_name,
    lastName: s.last_name,
    active: Boolean(s.active),
    siblingGroupId: s.sibling_group_id,
    partnerServerId: s.partner_server_id,
    icalToken: s.ical_token,
    roleIds: JSON.parse(s.roles_json) as number[],
    customValues: JSON.parse(s.custom_values_json) as Record<string, string | number | boolean>,
    absences: absenceMap.get(s.id) ?? [],
    createdAt: s.created_at,
  }));
}

export function getServices(): ChurchService[] {
  const rows = db
    .prepare('SELECT * FROM services ORDER BY starts_at ASC, id ASC')
    .all() as Array<{
    id: number;
    title: string;
    location: string;
    starts_at: string;
    ends_at: string;
    notes: string;
    requirements_json: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    location: r.location,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    notes: r.notes,
    requirements: JSON.parse(r.requirements_json) as ChurchService['requirements'],
  }));
}

export function getRosters(): Roster[] {
  const rosterRows = db
    .prepare('SELECT * FROM rosters ORDER BY start_date DESC, id DESC')
    .all() as Array<{
    id: number;
    title: string;
    start_date: string;
    end_date: string;
    status: Roster['status'];
    created_by: string;
    created_at: string;
  }>;

  const assignmentRows = db
    .prepare('SELECT * FROM assignments ORDER BY service_id ASC, role_id ASC, slot_index ASC, id ASC')
    .all() as Array<{
    id: number;
    roster_id: number;
    service_id: number;
    role_id: number;
    slot_index: number;
    server_id: number | null;
    locked: number;
  }>;

  const assignmentMap = new Map<number, Assignment[]>();
  for (const a of assignmentRows) {
    const list = assignmentMap.get(a.roster_id) ?? [];
    list.push({
      id: a.id,
      rosterId: a.roster_id,
      serviceId: a.service_id,
      roleId: a.role_id,
      slotIndex: a.slot_index,
      serverId: a.server_id,
      locked: Boolean(a.locked),
    });
    assignmentMap.set(a.roster_id, list);
  }

  return rosterRows.map((r) => ({
    id: r.id,
    title: r.title,
    startDate: r.start_date,
    endDate: r.end_date,
    status: r.status,
    createdBy: r.created_by,
    createdAt: r.created_at,
    assignments: assignmentMap.get(r.id) ?? [],
  }));
}

export function getUsers(): UserAccount[] {
  const rows = db
    .prepare('SELECT id, username, display_name, role, created_at FROM users ORDER BY id ASC')
    .all() as Array<{
    id: number;
    username: string;
    display_name: string;
    role: UserAccount['role'];
    created_at: string;
  }>;
  return rows.map((u) => ({
    id: u.id,
    username: u.username,
    displayName: u.display_name,
    role: u.role,
    createdAt: u.created_at,
  }));
}

export function getBootstrapData(): BootstrapPayload {
  return {
    settings: getSettings(),
    customFields: getCustomFields(),
    roles: getRoles(),
    siblingGroups: getSiblingGroups(),
    servers: getServers(),
    services: getServices(),
    rosters: getRosters(),
    users: getUsers(),
  };
}
