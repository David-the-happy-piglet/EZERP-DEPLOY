import express from 'express';
import mongoose from 'mongoose';
import User from '../Users/model.js';
import { UserRole } from '../Users/schema.js';
import { verifySession } from '../middleware/auth.js';
import { Report, Assignment, Attendance } from './models.js';
import { calculatePeriods, check, InputError, numeric, stringValue, summarize, validDay, validMonth } from './calculation.js';
import { candidates, reconcile, resolveJobs, searchJobs } from './sources.js';

const router = express.Router();
const handle = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const person = user => ({
    id: user._id, username: user.username, role: user.role,
    name: [user.lastName, user.firstName].filter(Boolean).join('') || user.username
});
const fields = 'username firstName lastName role';
const conflict = '记录已变化，请刷新后再操作';
const isReviewer = (u, a) => a && (a.leaderId === u.id || a.accountantId === u.id);
const visible = (u, id, a) => u.admin || u.hr || id === u.id || isReviewer(u, a);
const event = (u, action, comment = '') => ({
    by: u.id, name: u.name, action, comment, at: new Date()
});

router.use(verifySession, handle(async (req, _res, next) => {
    const user = await User.findById(req.session.user.id, fields).lean();
    check(user && user.role !== UserRole.GUEST, '没有机加工考核权限', 403);
    req.actor = {
        ...person(user), admin: user.role === UserRole.ADMIN, hr: user.role === UserRole.HR,
        operator: user.role === UserRole.MACHINING
    };
    next();
}));

router.get('/access', handle(async ({ actor, query }, res) => {
    const scope = { $or: [{ leaderId: actor.id }, { accountantId: actor.id }] };
    const direct = actor.admin || actor.hr || actor.operator;
    if (!query.month) return res.json({ allowed: direct || !!await Assignment.exists(scope) });
    // The home screen only needs counts. Keep the daily records and attendance in /month.
    const month = validMonth(query.month);
    const assigned = await Assignment.find(scope, 'leaderId accountantId').lean();
    if (!direct && !assigned.length) return res.json({ allowed: false });
    const staff = assigned.length ? await User.distinct('_id', {
        role: UserRole.MACHINING, _id: { $in: assigned.map(a => a._id), $ne: actor.id }
    }) : [];
    const current = assigned.filter(a => staff.includes(a._id));
    const date = { $gte: month + '-01', $lte: month + '-31' };
    const [todo, returned] = await Promise.all([
        current.length ? Report.countDocuments({ date, $or: [
            { status: 'submitted', employeeId: { $in: current.filter(a => a.leaderId === actor.id).map(a => a._id) } },
            { status: 'reviewed', employeeId: { $in: current.filter(a => (a.accountantId || a.leaderId) === actor.id).map(a => a._id) } }
        ] }) : 0,
        actor.operator ? Report.countDocuments({ date, employeeId: actor.id, status: 'returned' }) : 0
    ]);
    res.json({ allowed: true, todo, returned });
}));

router.get('/jobs', handle(async ({ actor, query }, res) => {
    check(actor.operator, '仅机加工员工可报工', 403);
    res.json(await searchJobs(query.q, query.standalone === 'true'));
}));

// Quality figures are the snapshot explicitly checked by the supervisor, not a join
// by just product name, nor a second deduction from already-adjusted good quantities.
function view(report) {
    const quality = report.inspections?.length ? {
        inspected: report.quantity,
        passed: report.inspections.reduce((sum, entry) => sum + entry.passed, 0)
    } : null;
    return { ...report, quality };
}

router.get('/month', handle(async ({ actor, query }, res) => {
    const month = validMonth(query.month);
    const assignments = await Assignment.find(actor.admin || actor.hr ? {} : {
        $or: [{ _id: actor.id }, { leaderId: actor.id }, { accountantId: actor.id }]
    }).lean();
    check(actor.admin || actor.hr || actor.operator || assignments.length, '未分配审核任务', 403);
    const mapping = new Map(assignments.map(a => [a._id, a]));
    const scope = actor.admin || actor.hr ? {} : { _id: { $in: [actor.id, ...mapping.keys()] } };
    const staff = await User.find({ role: UserRole.MACHINING, ...scope }, fields).sort({ username: 1 }).lean();
    const ids = staff.map(s => s._id);
    const [reports, totals, approvers] = await Promise.all([
        // Keep approved historical work visible to HR even after a transfer or account removal.
        Report.find({
            ...(actor.admin || actor.hr ? {} : { employeeId: { $in: ids } }),
            $or: [{ status: { $ne: 'draft' } }, { employeeId: actor.id }],
            date: { $gte: month + '-01', $lte: month + '-31' }
        })
            .sort({ date: -1, updatedAt: -1 }).lean(),
        Attendance.find(actor.admin || actor.hr ? { month } : { employeeId: { $in: ids }, month }).lean(),
        User.find(actor.admin ? { role: { $ne: UserRole.GUEST } } : {
            _id: { $in: assignments.flatMap(a => [a.leaderId, a.accountantId].filter(Boolean)) }
        }, fields).sort({ username: 1 }).lean()
    ]);
    const daily = reports.map(view);
    const byPerson = new Map(staff.map(s => [s._id, s]));
    const byEmployee = new Map();
    for (const r of daily) {
        if (!byPerson.has(r.employeeId)) {
            const former = { _id: r.employeeId, username: r.username, role: 'FORMER' };
            staff.push(former);
            byPerson.set(r.employeeId, former);
        }
        if (!byEmployee.has(r.employeeId)) byEmployee.set(r.employeeId, []);
        byEmployee.get(r.employeeId).push(r);
    }
    const attended = new Map(totals.map(t => [t.employeeId, t]));
    const employees = staff.map(s => {
        const a = mapping.get(s._id);
        const attendance = attended.get(s._id);
        const summary = summarize(byEmployee.get(s._id) || [], attendance);
        return {
            ...person(s), leaderId: a?.leaderId || '', accountantId: a?.accountantId || '',
            attendance: actor.admin || actor.hr || !attendance ? attendance : { hours: attendance.hours },
            summary
        };
    });
    res.json({ actor, month, employees, reports: daily, approvers: approvers.map(person) });
}));

async function targetEmployee(id) {
    check(await User.exists({ _id: id, role: UserRole.MACHINING }), '请选择机加工员工', 404);
}

router.put('/assignments/:id', handle(async ({ actor, params, body }, res) => {
    check(actor.admin, '只有管理员可以设置审核分工', 403);
    await targetEmployee(params.id);
    const leaderId = stringValue(body.leaderId, '审核人');
    const accountantId = stringValue(body.accountantId, '复核人', 100, true);
    const ids = [leaderId, accountantId].filter(Boolean);
    check(new Set([params.id, ...ids]).size === ids.length + 1, '报工、审核与复核人员不能重复');
    check(await User.countDocuments({ _id: { $in: ids }, role: { $ne: UserRole.GUEST } }) === ids.length,
        '审核人员无效');
    await Assignment.findByIdAndUpdate(params.id, { leaderId, accountantId, updatedBy: actor.id },
        { upsert: true, runValidators: true });
    res.json({ ok: true });
}));

// Manually confirmed monthly denominator only. Never infer attendance from output.
router.put('/attendance/:id/:month', handle(async ({ actor, params, body }, res) => {
    check(actor.admin || actor.hr, '仅人力资源或管理员可登记出勤', 403);
    await targetEmployee(params.id);
    const month = validMonth(params.month);
    const [year, monthNumber] = month.split('-').map(Number);
    const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const hours = numeric(body.hours, '月实际出勤小时', 0, days * 24);
    const source = stringValue(body.source, '核对依据', 120);
    await Attendance.findOneAndUpdate({ employeeId: params.id, month },
        { hours, source, updatedBy: actor.name }, { upsert: true });
    res.json({ ok: true });
}));

async function change(report, revision, fields, action) {
    check(report.revision === revision, conflict, 409);
    const updated = await Report.findOneAndUpdate({
        _id: report._id, revision, status: report.status
    }, { $set: fields, $inc: { revision: 1 }, $push: { history: action } },
    { new: true, runValidators: true }).lean();
    check(updated, conflict, 409);
    return view(updated);
}

router.put('/days/:date', handle(async ({ actor, body, params }, res) => {
    check(actor.operator, '仅机加工员工可填写自己的报工单', 403);
    const date = validDay(params.date);
    check(['draft', 'submit'].includes(body.action), '无效的报工操作');
    const identity = { employeeId: actor.id, date };
    const existing = await Report.findOne(identity).lean();
    check(!existing || ['draft', 'returned'].includes(existing.status), '已提交的报工单不可直接修改', 409);
    check((existing?.revision || 0) === body.revision, conflict, 409);
    const jobs = await resolveJobs(body.periods);
    const data = {
        ...calculatePeriods(body.periods, jobs),
        note: stringValue(body.note, '备注', 500, true),
        status: body.action === 'submit' ? 'submitted' : 'draft',
        username: actor.username
    };
    const action = event(actor, data.status);
    if (existing) return res.json(await change(existing, body.revision, data, action));
    const created = await Report.create({ ...identity, ...data, history: [action] });
    res.status(201).json(view(created.toObject()));
}));

router.delete('/days/:date', handle(async ({ actor, params, query }, res) => {
    check(actor.operator, '无权删除', 403);
    const deleted = await Report.findOneAndDelete({
        date: validDay(params.date), employeeId: actor.id, status: 'draft',
        revision: numeric(Number(query.revision), '版本', 1, 10000000, true),
        'history.action': { $ne: 'returned' }
    });
    check(deleted, '只能删除自己的未提交草稿，请刷新后核对', 409);
    res.json({ ok: true });
}));

router.use('/reports/:id', handle(async (req, _res, next) => {
    check(mongoose.isObjectIdOrHexString(req.params.id), '无效报工单');
    const report = await Report.findById(req.params.id).lean();
    check(report, '找不到报工单', 404);
    const assignment = await Assignment.findById(report.employeeId).lean();
    check(visible(req.actor, report.employeeId, assignment) && report.status !== 'draft', '无权查看此记录', 403);
    req.report = report;
    req.assignment = assignment;
    next();
}));

router.post('/reports/:id/review', handle(async ({ actor, report, assignment, body }, res) => {
    const leader = assignment?.leaderId === actor.id;
    const accountant = assignment?.accountantId === actor.id;
    const first = report.status === 'submitted' && leader;
    const second = report.status === 'reviewed' && (accountant || (leader && !assignment?.accountantId));
    const reopen = report.status === 'approved' && leader && body.action === 'return';
    check(actor.id !== report.employeeId && (first || second || reopen), '无权处理该审核环节或记录状态已变化', 403);
    check(['approve', 'return'].includes(body.action), '无效的审核操作');
    const returning = body.action === 'return';
    if (second && !returning) {
        check(accountant && report.history.at(-1)?.by !== actor.id,
            '同一人不能审核后再复核。请重新分配复核人或退回重报。', 409);
    }
    const comment = stringValue(body.comment, '退回原因', 500, !returning);
    const status = returning ? 'returned' : first && assignment.accountantId ? 'reviewed' : 'approved';
    const fields = returning ? { status, inspections: [] } : { status };
    res.json(await change(report, body.revision, fields, event(actor, status, comment)));
}));

router.get('/reports/:id/receipts', handle(async ({ actor, report, assignment }, res) => {
    check(assignment?.leaderId === actor.id && report.status === 'approved', '仅审核人可核对已通过的日报', 403);
    const options = await candidates(report);
    const used = await Report.distinct('inspections.recordId', {
        _id: { $ne: report._id }, 'inspections.recordId': { $in: options.map(r => r.recordId) }
    });
    res.json(options.filter(option => !used.includes(option.recordId)));
}));

router.put('/reports/:id/quality', handle(async ({ actor, report, assignment, body }, res) => {
    check(assignment?.leaderId === actor.id && report.status === 'approved', '仅审核人可核对已通过的日报', 403);
    const ids = body.ids;
    check(Array.isArray(ids) && ids.length > 0 && ids.length <= 500 && ids.every(id => typeof id === 'string')
        && new Set(ids).size === ids.length, '请选择不重复的质检记录');
    const inspections = await candidates(report, ids);
    check(inspections.length === ids.length, '请选择该员工相同产品、已完成两道质检的入库单');
    reconcile(report, inspections);
    const passed = inspections.reduce((sum, r) => sum + r.passed, 0);
    const remark = stringValue(body.comment, '合格率低于 98%，请填写复核意见', 500, passed * 100 >= report.quantity * 98);
    res.json(await change(report, body.revision, { inspections },
        event(actor, 'quality', '合格 ' + passed + ' / ' + report.quantity + ' 件。' + remark)));
}));

router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof InputError) return res.status(error.status).json({ message: error.message });
    if (error.code === 11000) return res.status(409).json({ message: '当日报工已存在或入库单已被使用，请刷新核对' });
    console.error('Machining operation failed', req.method, req.path, error.message);
    res.status(500).json({ message: '机加工考核操作失败，请稍后重试' });
});

export default router;
