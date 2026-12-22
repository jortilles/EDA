/**
 * Name conflicts when importing data models and dashboards.
 * The imports are sent first with onConflict 'ask': when an element with the same id or name already exists
 * the API answers 409 with it, nothing is saved and the user decides to overwrite it or to rename the import.
 */
export const IMPORT_CONFLICT_STATUS = 409;

export type ImportConflictType = 'datasource' | 'dashboard';

/** Existing element returned by the API in a 409 answer. */
export interface ImportConflict {
  _id: string;
  name: string;
}

export type ImportConflictDecision =
  | { action: 'overwrite' }
  | { action: 'rename'; name: string };

/** Query string of the import endpoints: 'ask' until the user has decided. */
export function importConflictQuery(decision: ImportConflictDecision | null): string {
  const params = new URLSearchParams();
  if (!decision) {
    params.set('onConflict', 'ask');
  } else if (decision.action === 'overwrite') {
    params.set('onConflict', 'overwrite');
  } else {
    params.set('onConflict', 'rename');
    params.set('name', decision.name);
  }
  return `?${params.toString()}`;
}

/**
 * Runs an import asking the user on every name conflict (a new name may be taken too).
 * Returns null when the user cancels. Any error other than a conflict is rethrown.
 */
export async function runImportWithConflicts<T>(
  doImport: (decision: ImportConflictDecision | null) => Promise<T>,
  ask: (conflict: ImportConflict) => Promise<ImportConflictDecision | null>
): Promise<T | null> {
  let decision: ImportConflictDecision | null = null;
  while (true) {
    try {
      return await doImport(decision);
    } catch (err) {
      if (err?.status !== IMPORT_CONFLICT_STATUS || !err?.data?.conflict) throw err;
      decision = await ask(err.data.conflict);
      if (!decision) return null;
    }
  }
}
