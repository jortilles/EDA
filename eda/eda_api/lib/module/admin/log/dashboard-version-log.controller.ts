import { NextFunction, Request, Response } from 'express';
import { listVersions } from '../../../services/dashboard-version-log/dashboard-version-log.service';

export class DashboardVersionLogController {

    // Global (all dashboards) version history for the "Versiones de informes" admin tab.
    static async list(req: Request, res: Response, next: NextFunction) {
        try {
            const qs: any = (req as any).qs || {};
            const versions = await listVersions({
                dashboardId: qs.dashboardId,
                date: qs.date,
                startDate: qs.startDate,
                endDate: qs.endDate,
            });
            return res.status(200).json(versions);
        } catch (err) {
            next(err);
        }
    }
}
