import Item from '../Items/model.js';
import Order from '../Orders/model.js';
import InventoryRecord from '../InventoryRecord/model.js';
import { DEFAULT_PRODUCT_VERSION, normalizeProductVersion, versionQuery } from '../utils/productVersion.js';
import { check, jobKey, stringValue } from './calculation.js';

const productTypes = ['PRODUCT', 'SEMI_PRODUCT'];
const orderFields = 'orderNumber items.itemId items.designNumber items.version items.itemName items.quantity ' +
    'items.productionProcess.machiningInfo.machineNumber items.productionProcess.secondaryMachiningInfo.machineNumber';
const itemFields = 'name designNumber version type';

function orderJobs(orders) {
    return orders.flatMap(order => order.items.map(item => ({
        orderId: order._id, orderNumber: order.orderNumber, itemId: item.itemId,
        name: item.itemName, designNumber: item.designNumber,
        version: normalizeProductVersion(item.version), orderQuantity: item.quantity,
        machines: [...new Set((item.productionProcess || []).flatMap(step =>
            [step.machiningInfo?.machineNumber, step.secondaryMachiningInfo?.machineNumber])
            .map(number => number?.trim()).filter(Boolean))]
    })));
}

function standaloneJobs(items) {
    return items.map(item => ({
        orderId: '', orderNumber: '', itemId: item._id, designNumber: item.designNumber,
        name: item.name, version: normalizeProductVersion(item.version), itemType: item.type
    }));
}

export async function searchJobs(query, standalone) {
    const text = stringValue(query, '搜索词', 60, true);
    const match = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    // A V1 search must also find historical documents whose version was never filled in.
    const legacyV1 = text.toUpperCase() === DEFAULT_PRODUCT_VERSION;
    if (standalone) {
        const items = await Item.find({
            type: { $in: productTypes }, $or: [
                { name: match }, { designNumber: match }, { version: match },
                ...(legacyV1 ? [versionQuery(DEFAULT_PRODUCT_VERSION)] : [])
            ]
        }, itemFields).sort({ updatedAt: -1 }).limit(60).lean();
        return standaloneJobs(items);
    }
    const orders = await Order.find({
        status: { $ne: 'CANCELLED' },
        $or: [
            { orderNumber: match }, { 'items.designNumber': match }, { 'items.itemName': match }, { 'items.version': match },
            ...(legacyV1 ? [{ items: { $elemMatch: versionQuery(DEFAULT_PRODUCT_VERSION) } }] : [])
        ]
    }, orderFields).sort({ createdAt: -1 }).limit(60).lean();
    return orderJobs(orders).filter(job => [job.name, job.designNumber, job.orderNumber, job.version].some(v => match.test(v || ''))).slice(0, 100);
}

export async function resolveJobs(periods) {
    check(Array.isArray(periods) && periods.length <= 96, '报工时段格式无效');
    const orders = new Set(), items = new Set();
    for (const period of periods) {
        check(Array.isArray(period?.rows) && period.rows.length <= 100, '请填写机台明细');
        for (const line of period.rows) {
            const id = stringValue(line?.itemId, '产品', 120);
            if (line.orderId) orders.add(stringValue(line.orderId, '订单', 120));
            else items.add(id);
        }
    }
    const [orderData, itemData] = await Promise.all([
        Order.find({ _id: { $in: [...orders] }, status: { $ne: 'CANCELLED' } }, orderFields).lean(),
        Item.find({ _id: { $in: [...items] }, type: { $in: productTypes } }, itemFields).lean()
    ]);
    const jobs = [...orderJobs(orderData), ...standaloneJobs(itemData)];
    // A saved order may have more than one drawing revision for the same item.
    // Older clients without a version can still select an unambiguous item.
    const sourceKey = job => JSON.stringify([job.orderId || '', job.itemId]);
    const lookup = new Map();
    for (const job of jobs) {
        const key = sourceKey(job);
        if (!lookup.has(key)) lookup.set(key, []);
        lookup.get(key).push(job);
    }
    const selected = new Map();
    for (const row of periods.flatMap(period => period.rows)) {
        const options = lookup.get(sourceKey(row)) || [];
        if (!options.length) continue;
        const matches = options.filter(job =>
            (!row.version || job.version === normalizeProductVersion(row.version)) &&
            (!row.designNumber || row.designNumber === job.designNumber));
        check(matches.length && matches.every(job => job.designNumber === matches[0].designNumber &&
            job.version === matches[0].version), '订单或产品的图号、版本已变化或不唯一，请重新选择', 409);
        selected.set(jobKey(row), matches[0]);
    }
    return selected;
}

// V3.5 deducts rejects at each QC stage from the original receipt. The separately
// generated DEFECTIVE_PRODUCT receipt is never a second source of production.
export function receipt(record, item) {
    if (!record || record.items.length !== 1 || !item || !productTypes.includes(item.type)) return null;
    const [{ itemId, quantity: passed }] = record.items;
    const rejects = [...(record.SizeRejectedItems || []), ...(record.AppearanceRejectedItems || [])];
    if (!Number.isSafeInteger(passed) || passed < 0 || rejects.some(r =>
        r.itemId !== itemId || !Number.isSafeInteger(r.quantity) || r.quantity < 0)) return null;
    const rejected = rejects.reduce((sum, r) => sum + r.quantity, 0);
    if (!passed && !rejected) return null;
    return {
        recordId: record._id, designNumber: item.designNumber, version: normalizeProductVersion(item.version),
        orderId: record.orderId || '', passed, rejected, date: record.createdAt
    };
}

function matches(job, inspection) {
    return job.designNumber === inspection.designNumber && job.version === inspection.version &&
        (!inspection.orderId || !job.orderId || inspection.orderId === job.orderId);
}

export async function candidates(report, ids) {
    const rows = report.periods.flatMap(p => p.rows);
    const products = await Item.find({
        designNumber: { $in: [...new Set(rows.map(r => r.designNumber))] },
        type: { $in: productTypes }
    }, 'designNumber version type').lean();
    const items = new Map(products.map(i => [i._id, i]));
    const query = {
        type: 'in', producerType: 'employee', producer: report.username,
        SizeQChecked: true, AppearanceQChecked: true, 'items.itemId': { $in: [...items.keys()] }
    };
    if (ids) query._id = { $in: ids };
    else {
        const day = Date.parse(report.date + 'T00:00:00+08:00');
        query.createdAt = { $gte: new Date(day - 7 * 86400000), $lt: new Date(day + 32 * 86400000) };
    }
    const records = await InventoryRecord.find(query,
        'orderId createdAt items SizeRejectedItems AppearanceRejectedItems').sort({ createdAt: -1 }).lean();
    return records.map(r => receipt(r, items.get(r.items[0]?.itemId)))
        .filter(r => r && rows.some(row => matches(row, r)));
}

export function reconcile(report, inspections) {
    const balances = report.periods.flatMap(p => p.rows.map(row => ({ ...row, remaining: row.pieces })));
    // Prefer exact order matches to unassigned rows. A receipt is always used whole.
    const sorted = [...inspections].sort((a, b) => Number(!!b.orderId) - Number(!!a.orderId));
    for (const inspection of sorted) {
        let total = inspection.passed + inspection.rejected;
        const available = balances.filter(row => matches(row, inspection))
            .sort((a, b) => Number(!!b.orderId) - Number(!!a.orderId));
        for (const row of available) {
            const take = Math.min(row.remaining, total);
            row.remaining -= take;
            total -= take;
        }
        check(!total, '入库数量超出对应订单、图号或版本的报工数量');
    }
    check(balances.every(row => row.remaining === 0), '质检总数必须与各图号版本的报工总数一致');
}
