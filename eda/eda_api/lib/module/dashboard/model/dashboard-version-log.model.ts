import * as mongoose from 'mongoose';

export interface IDashboardVersionLog extends mongoose.Document {
    dashboardId: string;
    dashboardTitle: string;
    action: 'created' | 'updated' | 'deleted';
    author: string;
    date: Date;
    snapshot?: any;
}

const DashboardVersionLogSchema = new mongoose.Schema({
    dashboardId: { type: String, required: true, index: true },
    dashboardTitle: { type: String },
    action: { type: String, enum: ['created', 'updated', 'deleted'], required: true },
    author: { type: String },
    date: { type: Date, default: Date.now, index: true },
    snapshot: { type: Object },
}, { collection: 'dashboard_version_log', strict: false });

export default mongoose.model<IDashboardVersionLog>('DashboardVersionLog', DashboardVersionLogSchema);
