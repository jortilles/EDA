import DashboardVersionLog from '../../module/dashboard/model/dashboard-version-log.model';

const MAX_VERSION_LOGS = 1000;

export interface RecordVersionInput {
    dashboardId: any;
    dashboardTitle: string;
    action: 'created' | 'updated' | 'deleted';
    author: string;
    snapshot?: any;
}

/**
 * Stores one dashboard change (the full persisted config/group, same shape saved to Mongo) and
 * evicts the oldest entries once the global history exceeds MAX_VERSION_LOGS.
 */
export async function recordVersion(input: RecordVersionInput): Promise<void> {
    try {
        await DashboardVersionLog.create({
            dashboardId: (input.dashboardId || '').toString(),
            dashboardTitle: input.dashboardTitle || '-',
            action: input.action,
            author: input.author,
            date: new Date(),
            snapshot: input.snapshot,
        });

        const count = await DashboardVersionLog.countDocuments();
        const excess = count - MAX_VERSION_LOGS;
        if (excess > 0) {
            const oldest = await DashboardVersionLog.find({}, '_id').sort({ date: 1 }).limit(excess).exec();
            await DashboardVersionLog.deleteMany({ _id: { $in: oldest.map(doc => doc._id) } });
        }
    } catch (err) {
        // Best-effort: a failure to record history must never break the dashboard save/delete flow
        console.error('Error recording dashboard version log:', err);
    }
}

export interface ListVersionsFilter {
    dashboardId?: string;
    date?: string;
    startDate?: string;
    endDate?: string;
}

function buildDateFilter(filter: ListVersionsFilter) {
    const query: any = {};
    if (filter.dashboardId) query.dashboardId = filter.dashboardId;

    if (filter.date) {
        const dayStart = new Date(`${filter.date}T00:00:00`);
        const dayEnd = new Date(`${filter.date}T23:59:59.999`);
        query.date = { $gte: dayStart, $lte: dayEnd };
    } else if (filter.startDate || filter.endDate) {
        query.date = {};
        if (filter.startDate) query.date.$gte = new Date(`${filter.startDate}T00:00:00`);
        if (filter.endDate) query.date.$lte = new Date(`${filter.endDate}T23:59:59.999`);
    }
    return query;
}

/** Lightweight listing (no snapshot payload) for the version-log tables. */
export async function listVersions(filter: ListVersionsFilter) {
    const query = buildDateFilter(filter);
    return DashboardVersionLog.find(query, '-snapshot').sort({ date: -1 }).exec();
}

/**
 * Full version document, including the stored snapshot, for the floating viewer. Also flags
 * whether this is the newest entry for its dashboard, independent of any date filter the caller
 * used to list versions, so "Sobrescribir" can be disabled when it would be a no-op.
 */
export async function getVersionById(versionId: string) {
    const version = await DashboardVersionLog.findById(versionId).exec();
    if (!version) return null;

    const latest = await DashboardVersionLog.findOne({ dashboardId: version.dashboardId }, '_id').sort({ date: -1 }).exec();
    const isLatest = !!latest && latest._id.toString() === version._id.toString();

    return { ...version.toObject(), isLatest };
}
