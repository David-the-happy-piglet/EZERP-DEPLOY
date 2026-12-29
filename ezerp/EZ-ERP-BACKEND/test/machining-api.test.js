import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import express from 'express';
import mongoose from 'mongoose';
import router from '../EZ-ERP/Machining/routes.js';
import { Report, Assignment, Attendance } from '../EZ-ERP/Machining/models.js';
import Order from '../EZ-ERP/Orders/model.js';
import User from '../EZ-ERP/Users/model.js';
import Item from '../EZ-ERP/Items/model.js';
import InventoryRecord from '../EZ-ERP/InventoryRecord/model.js';

const uri = process.env.MACHINING_TEST_URI;
test('独立数据库中验证权限、并发、退回、复核、质检和跨月汇总', {
    skip: !uri && '需提供本地 MACHINING_TEST_URI'
}, async t => {
    assert.match(uri, /^mongodb:\/\/(localhost|127\.0\.0\.1):\d+\/?$/);
    const dbName = 'machining_test_' + randomUUID().replaceAll('-', '');
    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 4000 });
    t.after(async () => {
        if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
    await Promise.all([Report.init(), Assignment.init(), Attendance.init()]);
    const roles = { worker: 'MACHINING', other: 'MACHINING', leader: 'PMANAGER', cost: 'FINANCE',
        office: 'HR', admin: 'ADMIN', stranger: 'FINANCE', guest: 'GUEST' };
    await User.collection.insertMany(Object.entries(roles).map(([id, role]) => ({
        _id: id, username: id, role, firstName: id
    })));
    const product = { name: '盒体', designNumber: 'TEST-1', version: 'V2' };
    await Item.collection.insertMany([{ ...product, _id: 'box', type: 'PRODUCT' },
        { ...product, _id: 'semi', type: 'SEMI_PRODUCT' }]);
    await Order.collection.insertOne({ _id: 'order', orderNumber: 'ORDER-1', status: 'PROCESSING',
        items: [{ ...product, itemId: 'box', itemName: '盒体', price: 12, quantity: 200 }] });
    const qc = { orderId: 'order', createdAt: new Date('2027-01-13'), type: 'in', producer: 'worker',
        producerType: 'employee', SizeQChecked: true, AppearanceQChecked: true,
        items: [{ itemId: 'semi', quantity: 39 }], SizeRejectedItems: [{ itemId: 'semi', quantity: 1 }] };
    await InventoryRecord.collection.insertMany([{ ...qc, _id: 'ok' }, { ...qc, _id: 'unverified', SizeQChecked: false },
        { ...qc, _id: 'someoneElse', producer: 'other' }, { ...qc, _id: 'vendor', producerType: 'supplier' }]);

    const app = express();
    app.use(express.json());
    // The fixture supplies the same session identity as V3.5 after login.
    app.use((req, res, next) => {
        const id = req.get('X-Test-User');
        req.session = id ? { user: { id } } : {};
        next();
    });
    app.use('/api/machining', router);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    async function call(user, path, method = 'GET', payload, status = 200) {
        const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/machining/' + path, {
            method, headers: { 'X-Test-User': user, 'Content-Type': 'application/json' },
            body: payload && JSON.stringify(payload)
        });
        const data = await res.json();
        assert.equal(res.status, status, [user, path, data.message].join(' '));
        return data;
    }
    const month = 'month?month=2027-01';
    await call('', month, 'GET', null, 401);
    await call('guest', month, 'GET', null, 403);
    await call('stranger', month, 'GET', null, 403);
    await call('admin', 'assignments/worker', 'PUT', { leaderId: 'worker' }, 400);
    await call('admin', 'assignments/worker', 'PUT', { leaderId: 'leader', accountantId: 'leader' }, 400);
    await call('admin', 'assignments/worker', 'PUT', { leaderId: 'guest' }, 400);
    await call('worker', 'assignments/worker', 'PUT', { leaderId: 'leader' }, 403);
    await call('admin', 'assignments/worker', 'PUT', { leaderId: 'leader', accountantId: 'cost' });
    const afterAssignment = await User.find({}, 'role').lean();
    assert.deepEqual(Object.fromEntries(afterAssignment.map(u => [u._id, u.role])), roles,
        '审核分工不得重写原有 ERP 职务');
    const [job] = await call('worker', 'jobs?q=TEST');
    assert.equal(job.version, 'V2');
    assert.equal(job.price, undefined);
    const rows = Array.from({ length: 5 }, (_, i) => ({ ...job, batchSize: 200, machine: 'M' + i, pieces: 8,
        process: 58, perCycle: 1, clamp: 2, tool: 0, wait: 0 }));
    const body = { employeeId: 'other', action: 'draft', revision: 0, minutes: 20000,
        periods: [{ start: '08:00', end: '16:00', rows }] };
    const url = 'days/2027-01-13';
    const access = 'access?month=2027-01';
    assert.deepEqual(await call('stranger', access), { allowed: false });
    assert.equal((await call('worker', 'jobs?q=V2'))[0].itemId, 'box');
    await call('worker', url, 'PUT', { ...body, periods: [{ ...body.periods[0],
        rows: [{ ...rows[0], version: 'V3' }] }] }, 409);
    assert.equal(await Report.countDocuments(), 0);
    await Order.collection.insertOne({ _id: 'legacy', orderNumber: 'OLD', status: 'PROCESSING',
        items: [undefined, 'rev-A'].map(version => ({ ...product, itemId: 'box', itemName: '盒体', version,
            productionProcess: [{ machiningInfo: { machineNumber: ' CNC-03 ', tooling: 'hidden' } },
                { secondaryMachiningInfo: { machineNumber: 'CNC-03' } }] })) });
    const old = await call('worker', 'jobs?q=OLD');
    assert.deepEqual(old.map(job => job.version), ['V1', 'REV-A']);
    assert.deepEqual(old[0].machines, ['CNC-03']);
    const mixed = await call('worker', 'days/2026-12-15', 'PUT', { ...body, periods: [{ ...body.periods[0],
        rows: old.map((job, index) => ({ ...rows[index], ...job })) }] }, 201);
    assert.deepEqual(mixed.periods[0].rows.map(r => r.version), ['V1', 'REV-A']);
    assert.ok((await call('worker', 'jobs?q=V1')).some(job => job.orderId === 'legacy' && job.version === 'V1'));
    await Item.collection.insertOne({ _id: 'old-box', type: 'PRODUCT', name: '旧图', designNumber: 'X' });
    assert.ok((await call('worker', 'jobs?q=V1&standalone=true')).some(job => job.itemId === 'old-box'));
    // The same item ID and version can appear on two separately drawn lines of a legacy order.
    await Order.collection.insertOne({ _id: 'drawings', orderNumber: 'DRAWINGS', status: 'PROCESSING',
        items: ['A', 'B'].map(designNumber => ({ ...product, itemId: 'box', itemName: '盒体', designNumber })) });
    const drawings = await call('worker', 'jobs?q=DRAWINGS');
    const twoDrawings = await call('worker', 'days/2026-12-16', 'PUT', { ...body, periods: [{ ...body.periods[0],
        rows: drawings.map((job, index) => ({ ...rows[index], ...job })) }] }, 201);
    assert.deepEqual(twoDrawings.periods[0].rows.map(r => r.designNumber), ['A', 'B']);
    let day = await call('worker', url, 'PUT', body, 201);
    assert.equal(day.employeeId, 'worker');
    assert.equal(day.minutes, 480);
    assert.equal((await call('leader', month)).reports.length, 0);
    await call('worker', url, 'PUT', body, 409);
    day = await call('worker', url, 'PUT', { ...body, revision: day.revision, action: 'submit' });
    assert.equal((await call('leader', access)).todo, 1);
    assert.equal((await call('leader', 'access?month=2027-02')).todo, 0);
    assert.equal((await call('cost', access)).todo, 0);
    assert.equal((await call('other', month)).reports.length, 0);
    assert.equal((await call('worker', 'month?month=2027-02')).reports.length, 0);
    const review = (who, action, status = 200, comment = '') =>
        call(who, 'reports/' + day._id + '/review', 'POST', { revision: day.revision, action, comment }, status);
    await review('worker', 'approve', 403);
    await review('cost', 'approve', 403);
    await review('leader', 'return', 400);
    day = await review('leader', 'return', 200, '补充班次');
    day = await call('worker', url, 'PUT', { ...body, action: 'submit', revision: day.revision, note: '白班' });
    await call('worker', url, 'PUT', body, 409);
    day = await review('leader', 'approve');
    assert.equal(day.status, 'reviewed');
    assert.equal((await call('leader', access)).todo, 0);
    assert.equal((await call('cost', access)).todo, 1);
    assert.equal((await call('worker', month)).employees[0].summary.minutes, 0);
    await call('admin', 'assignments/worker', 'PUT', { leaderId: 'cost', accountantId: 'leader' });
    await review('leader', 'approve', 409);
    await call('admin', 'assignments/worker', 'PUT', { leaderId: 'leader', accountantId: 'cost' });
    day = await review('cost', 'approve');
    assert.equal(day.status, 'approved');
    const quality = 'reports/' + day._id + '/quality';
    const choices = await call('leader', 'reports/' + day._id + '/receipts');
    assert.deepEqual(choices.map(c => c.recordId), ['ok']);
    const inspection = { ids: ['ok'], revision: day.revision };
    await call('worker', quality, 'PUT', inspection, 403);
    await call('leader', quality, 'PUT', { ...inspection, ids: ['unverified'] }, 400);
    await call('leader', quality, 'PUT', inspection, 400);
    day = await call('leader', quality, 'PUT', { ...inspection, comment: '尺寸已复核' });
    const link = 'attendance/worker/2027-01';
    await call('worker', link, 'PUT', { hours: 8, source: '考勤' }, 403);
    await call('office', link, 'PUT', { hours: 8, source: '考勤' });
    const totals = (await call('worker', month)).employees[0].summary;
    assert.equal(totals.qualityRate, 97.5);
    assert.equal(totals.performanceRate, 100);
    const first = day;
    day = await call('worker', 'days/2027-01-14', 'PUT', { ...body, action: 'submit' }, 201);
    day = await review('leader', 'approve');
    day = await review('cost', 'approve');
    await call('leader', 'reports/' + day._id + '/quality', 'PUT',
        { revision: day.revision, ids: ['ok'], comment: '重复使用' }, 409);
    assert.equal((await call('worker', month)).employees[0].summary.qualityRate, null);
    day = first;
    day = await review('leader', 'return', 200, '数量更正');
    assert.equal(day.inspections.length, 0);
    assert.equal((await call('worker', month)).employees[0].summary.minutes, 480);
    // An existing machining employee may review a colleague without a change of role.
    await call('admin', 'assignments/worker', 'PUT', { leaderId: 'other' });
    day = await call('worker', url, 'PUT', { ...body, action: 'submit', revision: day.revision });
    await review('leader', 'approve', 403);
    day = await review('other', 'approve');
    assert.equal(day.status, 'approved');
    assert.equal((await User.findById('other')).role, 'MACHINING');
    assert.equal((await call('worker', month)).employees[0].summary.minutes, 960);
    await review('other', 'return', 200, '退回后只剩 1 月 14 日的一份已通过日报');
    await User.updateOne({ _id: 'worker' }, { $set: { role: 'OTHER' } });
    const former = (await call('office', month)).employees.find(e => e.id === 'worker');
    assert.equal(former.summary.minutes, 480);
    assert.equal(former.summary.performanceRate, 100);
});
