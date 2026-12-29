import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePeriods, jobKey, summarize, validDay } from '../EZ-ERP/Machining/calculation.js';
import { receipt, reconcile } from '../EZ-ERP/Machining/sources.js';

const job = { itemId: 'box', orderId: '1', designNumber: 'HN-1', version: 'V2' };
const jobs = new Map([[jobKey(job), job]]);
function period(start, end, machines = 1, params = {}) {
    const rows = Array.from({ length: machines }, (_, i) => ({
        ...job, machine: 'CNC-' + i, batchSize: 101, pieces: 8, perCycle: 1,
        process: 58, clamp: 2, tool: 0, wait: 0, ...params
    }));
    return { start, end, rows };
}
const day = (...periods) => calculatePeriods(periods, jobs);
const single = (params = {}) => day(period('08:00', '16:00', 5, params));

test('5 台各 8 件，每件 58 + 2 分钟，实际 8 小时。客户端不能覆盖结果或图号', () => {
    assert.throws(() => single({ designNumber: 'other' }), /订单或产品无效/);
    const report = single({ total: 0, name: 'other', sample: true });
    assert.equal(report.quantity, 40);
    assert.equal(report.minutes, 480);
    assert.equal(report.periods[0].rows[0].designNumber, 'HN-1');
    assert.equal(report.periods[0].rows[0].sample, false);
});

test('机台数改变时分段求平均再相加，不除以全天最大机台数', () => {
    const report = day(period('08:00', '12:00', 5, { pieces: 4 }), period('13:00', '17:00', 3, { pieces: 4 }));
    assert.equal(report.quantity, 32);
    assert.equal(report.minutes, 480);
    const two = period('08:00', '12:00', 2, { pieces: 4 });
    two.rows[0].pieces = 2;
    assert.equal(day(two).minutes, 180);
});

test('多件装夹均摊，换刀和等机时间每台仅计一次，100 套归打样', () => {
    const report = single({ batchSize: 100, perCycle: 2, tool: 12, wait: 18, confirmedBy: '编程员' });
    assert.equal(report.periods[0].rows[0].sample, true);
    assert.equal(report.minutes, 270);
    assert.throws(() => single({ wait: 10 }), /批产/);
    assert.throws(() => single({ batchSize: 99, wait: 12 }), /编程/);
    assert.throws(() => single({ tool: 481 }), /超过/);
});

test('拒绝无效日期、重叠、空时段、重复机号及错误数量', () => {
    assert.equal(validDay('2028-02-29'), '2028-02-29');
    assert.throws(() => validDay('2027-02-29'));
    assert.throws(() => day(period('08:00', '12:01'), period('12:00', '16:00')), /重叠/);
    assert.throws(() => day(period('23:00', '03:00')));
    assert.equal(day(period('16:00', '24:00')).minutes, 480);
    assert.throws(() => day(period('08:00', '12:00', 0)), /至少填写一台/);
    const p = period('08:00', '16:00', 2);
    p.rows[1].machine = ' cnc-0 ';
    assert.throws(() => day(p), /重复/);
    for (const invalid of [{ pieces: -1 }, { perCycle: 0 }, { pieces: 2.5 }, { process: null },
        { process: 0 }, { clamp: -2 }, { tool: Infinity }, { itemId: 'unknown' }]) {
        assert.throws(() => single(invalid));
    }
});

test('按累计工时除以已确认出勤，未审批不计，出勤缺失或为零不生成比例，超过 100% 不截断', () => {
    const report = { ...single(), status: 'approved', quality: { inspected: 40, passed: 39 } };
    const totals = summarize([report, { ...report, status: 'submitted' }, { ...report, status: 'returned' },
        { ...report, status: 'reviewed' }, { ...report, status: 'draft' }], { hours: 8 });
    assert.equal(totals.qualityRate, 97.5);
    assert.equal(totals.minutes, 480);
    assert.equal(totals.performanceRate, 100);
    assert.equal(totals.pending, 2);
    assert.equal(summarize([report]).performanceRate, null);
    assert.equal(summarize([report], { hours: 0 }).performanceRate, null);
    assert.equal(summarize([report], { hours: 4 }).performanceRate, 200);
    assert.equal(summarize([{ ...report, quality: null }]).qualityRate, null);
    const second = { ...report, quantity: 60, quality: { inspected: 60, passed: 59 } };
    assert.equal(summarize([report, second]).qualityRate, 98);
});

test('从扣减后的原入库记录恢复送检件数，排除不良品自动入库，校验订单、图号、版本和整单件数', () => {
    const source = {
        _id: 'R1', orderId: '1', items: [{ itemId: 'box', quantity: 37 }],
        SizeRejectedItems: [{ itemId: 'box', quantity: 2 }],
        AppearanceRejectedItems: [{ itemId: 'box', quantity: 1 }]
    };
    const evidence = receipt(source, { ...job, type: 'SEMI_PRODUCT' });
    assert.equal(evidence.passed, 37);
    assert.equal(evidence.rejected, 3);
    assert.equal(receipt(source, { ...job, type: 'DEFECTIVE_PRODUCT' }), null);
    reconcile(single(), [evidence]);
    for (const change of [{ passed: 30 }, { passed: 39 }, { orderId: '2' }, { designNumber: 'HN-2' }, { version: 'V1' }]) {
        assert.throws(() => reconcile(single(), [{ ...evidence, ...change }]));
    }
});
