import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { createCustomField, deleteCustomField, updateCustomField } from '../lib/api.ts';
import type { BootstrapPayload, CustomFieldDefinition, CustomFieldType } from '../types.ts';

interface CustomFieldsViewProps {
  data: BootstrapPayload;
  onRefresh: () => Promise<void>;
}

const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  text: 'Freitext',
  number: 'Zahl',
  date: 'Datum',
  boolean: 'Ja / Nein',
  select: 'Auswahlmenü',
  email: 'E-Mail-Adresse',
  phone: 'Telefonnummer',
};

export function CustomFieldsView({ data, onRefresh }: CustomFieldsViewProps) {
  const [editingField, setEditingField] = useState<CustomFieldDefinition | null>(null);
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState<CustomFieldType>('text');
  const [optionsText, setOptionsText] = useState('');
  const [required, setRequired] = useState(false);
  const [showInTable, setShowInTable] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingField(null);
    setLabel('');
    setFieldType('text');
    setOptionsText('');
    setRequired(false);
    setShowInTable(true);
    setError(null);
  };

  const startEdit = (field: CustomFieldDefinition) => {
    setEditingField(field);
    setLabel(field.label);
    setFieldType(field.fieldType);
    setOptionsText(field.options.join(', '));
    setRequired(field.required);
    setShowInTable(field.showInTable);
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedOptions = optionsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (fieldType === 'select' && parsedOptions.length === 0) {
      setError('Bitte mindestens eine Auswahloption (kommagetrennt) angeben.');
      return;
    }

    setSaving(true);
    try {
      if (editingField) {
        await updateCustomField(editingField.id, {
          label: label.trim(),
          fieldType,
          options: parsedOptions,
          required,
          showInTable,
          sortOrder: editingField.sortOrder,
        });
      } else {
        await createCustomField({
          label: label.trim(),
          fieldType,
          options: parsedOptions,
          required,
          showInTable,
        });
      }
      await onRefresh();
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Feld konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      await deleteCustomField(id);
      await onRefresh();
      if (editingField?.id === id) resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Feld konnte nicht gelöscht werden.');
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= data.customFields.length) return;
    const current = data.customFields[index];
    const swap = data.customFields[targetIdx];
    try {
      await updateCustomField(current.id, {
        label: current.label,
        fieldType: current.fieldType,
        options: current.options,
        required: current.required,
        showInTable: current.showInTable,
        sortOrder: swap.sortOrder,
      });
      await updateCustomField(swap.id, {
        label: swap.label,
        fieldType: swap.fieldType,
        options: swap.options,
        required: swap.required,
        showInTable: swap.showInTable,
        sortOrder: current.sortOrder,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sortierung fehlgeschlagen.');
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E2DACD] pb-5">
        <p className="text-xs font-medium tracking-widest uppercase text-[#6B1D2F]">
          Individuelle Konfiguration
        </p>
        <h2 className="font-serif text-3xl font-semibold text-[#1C1917] mt-1">
          Erfassungsfelder der Pfarrei
        </h2>
        <p className="text-sm text-[#6E655B] mt-1 max-w-2xl">
          Legen Sie frei fest, welche zusätzlichen Informationen pro Ministrant erfasst und in der Registertabelle angezeigt werden sollen.
        </p>
      </div>

      {error && (
        <div className="border border-[#991B1B]/30 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Field Builder Form */}
        <section className="lg:col-span-5 border border-[#E2DACD] bg-[#FFFFFF] p-6 h-fit">
          <h3 className="font-serif text-xl font-semibold text-[#1C1917] border-b border-[#E2DACD] pb-3 mb-4">
            {editingField ? `Feld bearbeiten: ${editingField.label}` : 'Neues Datenfeld hinzufügen'}
          </h3>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1">
                Feldbezeichnung *
              </label>
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="z. B. Talar-Größe, Allergien, Eltern-E-Mail"
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6E655B] mb-1">
                Feldtyp
              </label>
              <select
                value={fieldType}
                onChange={(e) => setFieldType(e.target.value as CustomFieldType)}
                className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
              >
                {(Object.keys(FIELD_TYPE_LABELS) as CustomFieldType[]).map((t) => (
                  <option key={t} value={t}>
                    {FIELD_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            {fieldType === 'select' && (
              <div>
                <label className="block text-xs font-medium text-[#6E655B] mb-1">
                  Auswahloptionen (kommagetrennt)
                </label>
                <input
                  type="text"
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder="z. B. S, M, L, XL"
                  className="w-full border border-[#E2DACD] bg-[#FBF9F5] px-3 py-2 text-sm focus:border-[#6B1D2F] focus:outline-none"
                />
              </div>
            )}

            <div className="space-y-2 pt-1">
              <label className="flex items-center gap-2.5 text-sm text-[#1C1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(e) => setRequired(e.target.checked)}
                  className="accent-[#6B1D2F] w-4 h-4"
                />
                <span>Als Pflichtfeld markieren</span>
              </label>
              <label className="flex items-center gap-2.5 text-sm text-[#1C1917] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showInTable}
                  onChange={(e) => setShowInTable(e.target.checked)}
                  className="accent-[#6B1D2F] w-4 h-4"
                />
                <span>Als Spalte im Ministranten-Register anzeigen</span>
              </label>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 bg-[#6B1D2F] hover:bg-[#541524] disabled:opacity-60 text-[#FBF9F5] px-4 py-2 text-sm font-medium cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{editingField ? 'Änderung speichern' : 'Feld hinzufügen'}</span>
              </button>
              {editingField && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="border border-[#E2DACD] px-3 py-2 text-sm text-[#6E655B] hover:text-[#1C1917] cursor-pointer"
                >
                  Abbrechen
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Active Fields & System Fields */}
        <section className="lg:col-span-7 space-y-6">
          <div className="border border-[#E2DACD] bg-[#FFFFFF]">
            <div className="px-6 py-4 border-b border-[#E2DACD] bg-[#F3EFE6] flex items-center justify-between">
              <h3 className="font-serif text-xl font-semibold text-[#1C1917]">
                Konfigurierte Zusatzfelder ({data.customFields.length})
              </h3>
            </div>

            {data.customFields.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#6E655B]">
                Noch keine eigenen Datenfelder angelegt. Erstellen Sie links Ihr erstes Pfarrei-Feld.
              </div>
            ) : (
              <div className="divide-y divide-[#E2DACD]">
                {data.customFields.map((f, index) => (
                  <div
                    key={f.id}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FBF9F5]"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#1C1917]">
                        {f.label}
                        {f.required ? ' *' : ''}
                      </p>
                      <p className="text-xs text-[#6E655B] mt-0.5">
                        {FIELD_TYPE_LABELS[f.fieldType]}
                        {f.fieldType === 'select' && f.options.length > 0
                          ? ` (${f.options.join(', ')})`
                          : ''}
                        {' · '}
                        {f.showInTable ? 'In Tabelle sichtbar' : 'Nur im Profil'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => handleMove(index, -1)}
                        aria-label="Nach oben verschieben"
                        className="p-1.5 border border-[#E2DACD] text-[#6E655B] hover:text-[#1C1917] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === data.customFields.length - 1}
                        onClick={() => handleMove(index, 1)}
                        aria-label="Nach unten verschieben"
                        className="p-1.5 border border-[#E2DACD] text-[#6E655B] hover:text-[#1C1917] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(f)}
                        className="border border-[#E2DACD] px-2.5 py-1 text-xs text-[#1C1917] hover:bg-[#F3EFE6] cursor-pointer"
                      >
                        Bearbeiten
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(f.id)}
                        aria-label={`Feld ${f.label} löschen`}
                        className="p-1.5 border border-[#E2DACD] text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-[#E2DACD] bg-[#F3EFE6]/60 p-5">
            <p className="text-xs font-medium tracking-wider uppercase text-[#6E655B]">
              Feste Planungs-Stammdaten
            </p>
            <p className="text-xs text-[#6E655B] mt-1.5 leading-relaxed">
              Vor- und Nachname, Aktiv-Status, Geschwistergruppe, Team-Partner, beherrschte Dienstarten, Abwesenheiten sowie der persönliche iCal-Token sind fest integriert, da der automatische Dienstplan-Generator darauf aufbaut.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
