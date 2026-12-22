import { Response } from 'express';
import DataSource, { IDataSource } from '../../module/datasource/model/datasource.model';
import Dashboard, { IDashboard } from '../../module/dashboard/model/dashboard.model';

/**
 * What an import does when an element with the same id or name already exists:
 * - ask: nothing is saved, the API answers 409 with the existing element so the user can decide.
 * - overwrite: the existing element is overwritten (its _id is kept).
 * - rename: the element is created as a new one (new _id) with the given name.
 * Without an action the imports keep their historic behaviour (overwrite by _id), which the
 * transfers between Edalitics instances rely on.
 */
export type ImportConflictAction = 'ask' | 'overwrite' | 'rename';

export const IMPORT_CONFLICT_STATUS = 409;

export interface ImportConflict {
    _id: string;
    name: string;
}

export class ImportConflictService {

    static parseAction(value: any): ImportConflictAction | undefined {
        return ['ask', 'overwrite', 'rename'].includes(value) ? value : undefined;
    }

    /** Case insensitive exact match of a name. */
    static exactName(name: string) {
        const escaped = String(name || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return { $regex: `^${escaped}$`, $options: 'i' };
    }

    /** Data model with the given name, the most recently created one if there are several. */
    static async findDataSourceByName(name: string): Promise<IDataSource | null> {
        if (!String(name || '').trim()) return null;
        return DataSource.findOne({ 'ds.metadata.model_name': this.exactName(name) }).sort({ _id: -1 }).exec();
    }

    /** Dashboard with the given title, the most recently created one if there are several. */
    static async findDashboardByName(name: string): Promise<IDashboard | null> {
        if (!String(name || '').trim()) return null;
        return Dashboard.findOne({ 'config.title': this.exactName(name) }).sort({ _id: -1 }).exec();
    }

    static sendConflict(res: Response, conflict: ImportConflict) {
        return res.status(IMPORT_CONFLICT_STATUS).json({
            ok: false,
            status: IMPORT_CONFLICT_STATUS,
            message: `An element named "${conflict.name}" already exists`,
            conflict
        });
    }
}
