import api from '../services/api';

export interface Person { id: string; username: string; name: string; role: string }
export interface Job {
    orderId: string; orderNumber: string; itemId: string; name: string; designNumber: string;
    version: string; orderQuantity?: number; machines?: string[]; itemType?: string;
}
export interface Machine extends Job {
    machine: string; pieces: number; batchSize: number; perCycle: number; process: number;
    clamp: number; tool: number; wait: number; confirmedBy: string;
}
export interface Period { start: string; end: string; rows: Machine[] }
export const statuses = {
    draft: '草稿', submitted: '待审核', reviewed: '待复核', returned: '已退回', approved: '已通过'
};
export type Status = keyof typeof statuses;
export interface Receipt {
    recordId: string; designNumber: string; version: string; orderId: string;
    passed: number; rejected: number; date: string;
}
export interface Daily {
    _id: string; employeeId: string; date: string; status: Status; revision: number; note: string;
    periods: (Period & { minutes: number; duration: number })[];
    quantity: number; minutes: number; quality: { inspected: number; passed: number } | null;
    inspections: Receipt[];
    history: { by: string; action: Status | 'quality'; name: string; at: string; comment: string }[];
}
export interface Summary {
    approved: number; pending: number; minutes: number; pieces: number; inspected: number;
    passed: number; qualityRate: number | null; performanceRate: number | null;
}
export interface Employee extends Person {
    leaderId: string; accountantId: string;
    attendance?: { hours: number; source?: string; updatedBy?: string };
    summary: Summary;
}
export interface Month {
    actor: Person & { admin: boolean; hr: boolean; operator: boolean };
    month: string; employees: Employee[]; approvers: Person[]; reports: Daily[];
}
export type Save = (request: () => ReturnType<typeof api.put>, success: string) => Promise<void>;

export interface Access { allowed: boolean; todo?: number; returned?: number }
const base = '/machining';
export const machining = {
    access: (month?: string) => api.get<Access>(base + '/access', { params: { month } }),
    month: (month: string) => api.get<Month>(base + '/month', { params: { month } }),
    jobs: (q: string, standalone: boolean) => api.get<Job[]>(base + '/jobs', { params: { q, standalone } }),
    assign: (id: string, leaderId: string, accountantId: string) =>
        api.put(base + '/assignments/' + encodeURIComponent(id), { leaderId, accountantId }),
    attendance: (id: string, month: string, hours: number, source: string) =>
        api.put(base + '/attendance/' + encodeURIComponent(id) + '/' + month, { hours, source }),
    save: (date: string, action: 'draft' | 'submit', revision: number, periods: Period[], note: string) =>
        api.put(base + '/days/' + date, { action, revision, periods, note }),
    remove: (day: Daily) => api.delete(base + '/days/' + day.date, { params: { revision: day.revision } }),
    review: (day: Daily, action: 'approve' | 'return', comment: string) =>
        api.post(base + '/reports/' + day._id + '/review', { action, revision: day.revision, comment }),
    receipts: (id: string) => api.get<Receipt[]>(base + '/reports/' + id + '/receipts'),
    quality: (day: Daily, ids: string[], comment: string) =>
        api.put(base + '/reports/' + day._id + '/quality', { ids, revision: day.revision, comment })
};

export { requestError as failure } from '../services/api';

export const hours = (minutes: number) => (minutes / 60).toFixed(2);
export const percent = (n: number | null) => n == null ? '—' : n.toFixed(2) + '%';
export const nameOf = (user: Person) => user.name === user.username ? user.name : user.name + '（' + user.username + '）';
export const below = (ratio: number | null) => ratio != null && ratio < 98;
export const productSource = (job: Job) => job.orderNumber ||
    (job.itemType === 'SEMI_PRODUCT' ? '机加工半成品' : '成品');
export function mayReview(day: Daily, employee: Employee, id: string) {
    return (day.status === 'submitted' && employee.leaderId === id) ||
        (day.status === 'reviewed' && (employee.accountantId || employee.leaderId) === id);
}
export const machineMinutes = (r: Machine) =>
    r.pieces * (r.process + r.clamp) / (r.perCycle || 1) + r.tool + r.wait;
export const periodMinutes = (p: Period) =>
    p.rows.reduce((n, r) => n + machineMinutes(r), 0) / (p.rows.length || 1);
