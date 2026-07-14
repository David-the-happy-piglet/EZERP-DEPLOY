import Order from '../Orders/model.js';
import Item from '../Items/model.js';
import InventoryRecord from '../InventoryRecord/model.js';
import { normalizeProductVersion, productKey } from './productVersion.js';

const PRODUCT_TYPES = ['PRODUCT', 'CUTTING_SEMI_PRODUCT', 'SEMI_PRODUCT', 'DEFECTIVE_PRODUCT'];
const PROGRESS_ORDER_STATUSES = ['PENDING', 'PROCESSING', 'SHIPPED'];

const CATEGORY_LABELS = {
    CUTTING_SEMI_PRODUCT: '线切割半成品',
    SEMI_PRODUCT: '半成品',
    PRODUCT: '成品',
    DEFECTIVE_PRODUCT: '不良品'
};

function startOfDay(value) {
    const date = value ? new Date(value) : new Date();
    date.setHours(0, 0, 0, 0);
    return date;
}

function endOfDay(value) {
    const date = startOfDay(value);
    date.setHours(23, 59, 59, 999);
    return date;
}

function addDays(value, days) {
    const date = startOfDay(value);
    date.setDate(date.getDate() + days);
    return date;
}

function pct(numerator, denominator) {
    if (!denominator || denominator <= 0) return 0;
    return Math.round((numerator / denominator) * 1000) / 10;
}

function getOrderDate(order) {
    return new Date(order.receivedDate || order.createdAt || 0).getTime();
}

function cleanOrder(order) {
    return order.toObject ? order.toObject() : order;
}

async function getProgressOrders(includeOrderNumber = null) {
    const query = includeOrderNumber
        ? { status: { $ne: 'CANCELLED' } }
        : { status: { $in: PROGRESS_ORDER_STATUSES } };

    const orders = (await Order.find(query).sort({ receivedDate: 1, createdAt: 1 })).map(cleanOrder);
    orders.sort((a, b) => getOrderDate(a) - getOrderDate(b));
    return orders;
}

function collectDesignNumbers(orders) {
    return [...new Set(orders.flatMap(order => (order.items || []).map(item => item.designNumber).filter(Boolean)))];
}

function addToMap(map, key, value) {
    map.set(key, (map.get(key) || 0) + value);
}

async function getItemContext(designNumbers) {
    const items = await Item.find({ designNumber: { $in: designNumbers } });
    const itemById = new Map();
    const itemIdsByKey = new Map();
    const stockByType = {};
    const stockByTypeByOrder = {};

    PRODUCT_TYPES.forEach(type => {
        stockByType[type] = new Map();
        stockByTypeByOrder[type] = new Map();
    });

    items.forEach(item => {
        const raw = item.toObject ? item.toObject() : item;
        const key = productKey(raw.designNumber, raw.version);
        itemById.set(String(raw._id), raw);
        if (raw.designNumber) {
            if (!itemIdsByKey.has(key)) itemIdsByKey.set(key, []);
            itemIdsByKey.get(key).push(String(raw._id));
        }
        if (PRODUCT_TYPES.includes(raw.type) && raw.designNumber) {
            if (raw.orderNumber) {
                addToMap(stockByTypeByOrder[raw.type], `${raw.orderNumber}::${key}`, Number(raw.quantity) || 0);
            } else {
                addToMap(stockByType[raw.type], key, Number(raw.quantity) || 0);
            }
        }
    });

    return { itemById, itemIdsByKey, stockByType, stockByTypeByOrder };
}

async function hydrateRecordItems(records, itemById) {
    const missingIds = [
        ...new Set(
            records
                .flatMap(record => (record.items || []).map(item => String(item.itemId)))
                .filter(itemId => itemId && !itemById.has(itemId))
        )
    ];

    if (missingIds.length === 0) return;

    const items = await Item.find({ _id: { $in: missingIds } });
    items.forEach(item => {
        const raw = item.toObject ? item.toObject() : item;
        itemById.set(String(raw._id), raw);
    });
}

function initOrderProgress(orders, itemIdsByKey = new Map()) {
    const progressByOrderId = new Map();

    orders.forEach(order => {
        const orderId = String(order._id);
        const entry = {
            orderId,
            orderNumber: order.orderNumber,
            customerName: order.customerId?.CompanyNickname || order.customerId?.companyName || '',
            dueDate: order.dueDate,
            receivedDate: order.receivedDate || order.createdAt,
            targetQuantity: 0,
            shippedQuantity: 0,
            cuttingSemiQuantity: 0,
            machiningSemiQuantity: 0,
            productQuantity: 0,
            defectiveQuantity: 0,
            items: new Map()
        };

        (order.items || []).forEach(orderItem => {
            const designNumber = orderItem.designNumber || 'Unknown';
            const version = normalizeProductVersion(orderItem.version);
            const key = productKey(designNumber, version);
            if (!entry.items.has(key)) {
                entry.items.set(key, {
                    key,
                    designNumber,
                    version,
                    itemName: orderItem.itemName,
                    targetQuantity: 0,
                    shippedQuantity: 0,
                    cuttingSemiQuantity: 0,
                    machiningSemiQuantity: 0,
                    productQuantity: 0,
                    defectiveQuantity: 0,
                    itemIds: itemIdsByKey.get(key) || []
                });
            }
            const itemEntry = entry.items.get(key);
            const target = Number(orderItem.quantity) || 0;
            const shipped = Number(orderItem.dispatchedQuantity) || 0;
            itemEntry.targetQuantity += target;
            itemEntry.shippedQuantity += shipped;
            entry.targetQuantity += target;
            entry.shippedQuantity += shipped;
        });

        progressByOrderId.set(orderId, entry);
    });

    return progressByOrderId;
}

function allocateStockToOrders(orders, stockByType, itemIdsByKey, stockByTypeByOrder = {}) {
    const progressByOrderId = initOrderProgress(orders, itemIdsByKey);
    const typeToField = {
        PRODUCT: 'productQuantity',
        CUTTING_SEMI_PRODUCT: 'cuttingSemiQuantity',
        SEMI_PRODUCT: 'machiningSemiQuantity',
        DEFECTIVE_PRODUCT: 'defectiveQuantity'
    };

    for (const type of ['PRODUCT', 'CUTTING_SEMI_PRODUCT', 'SEMI_PRODUCT', 'DEFECTIVE_PRODUCT']) {
        const availableByDesign = new Map(stockByType[type] || []);
        const availableByOrderDesign = new Map(stockByTypeByOrder[type] || []);
        const field = typeToField[type];

        orders.forEach(order => {
            const orderEntry = progressByOrderId.get(String(order._id));
            (order.items || []).forEach(orderItem => {
                const designNumber = orderItem.designNumber || 'Unknown';
                const key = productKey(designNumber, orderItem.version);
                const itemEntry = orderEntry.items.get(key);
                if (!itemEntry) return;

                const target = Number(orderItem.quantity) || 0;
                const shipped = Number(orderItem.dispatchedQuantity) || 0;
                const remainingForFinished = Math.max(0, target - shipped);
                const remainingForWip = Math.max(0, target - shipped - itemEntry.productQuantity);
                const need = type === 'PRODUCT' ? remainingForFinished : remainingForWip;
                if (need <= 0) return;

                const orderKey = `${order.orderNumber}::${key}`;
                const orderAvailable = availableByOrderDesign.get(orderKey) || 0;
                const orderAllocated = Math.min(orderAvailable, need);
                if (orderAllocated > 0) {
                    itemEntry[field] += orderAllocated;
                    orderEntry[field] += orderAllocated;
                    availableByOrderDesign.set(orderKey, orderAvailable - orderAllocated);
                }

                const remainingNeed = need - orderAllocated;
                const available = availableByDesign.get(key) || 0;
                const allocated = Math.min(available, remainingNeed);
                if (allocated <= 0) return;

                itemEntry[field] += allocated;
                orderEntry[field] += allocated;
                availableByDesign.set(key, available - allocated);
            });
        });
    }

    return progressByOrderId;
}

function serializeProgress(entry) {
    const completedQuantity = Math.min(entry.targetQuantity, entry.shippedQuantity + entry.productQuantity);
    return {
        ...entry,
        completedQuantity,
        completedPercent: pct(completedQuantity, entry.targetQuantity),
        productStockPercent: pct(entry.productQuantity, entry.targetQuantity),
        items: Array.from(entry.items.values()).map(item => {
            const itemCompleted = Math.min(item.targetQuantity, item.shippedQuantity + item.productQuantity);
            return {
                ...item,
                productQuantity: Math.min(item.productQuantity, Math.max(0, item.targetQuantity - item.shippedQuantity)),
                completedQuantity: itemCompleted,
                completedPercent: pct(itemCompleted, item.targetQuantity)
            };
        })
    };
}

function sumRecordItemsByType(records, itemById) {
    const totalsByType = {};
    PRODUCT_TYPES.forEach(type => {
        totalsByType[type] = new Map();
    });

    records.forEach(record => {
        (record.items || []).forEach(recordItem => {
            const item = itemById.get(String(recordItem.itemId));
            if (!item || !item.designNumber || !PRODUCT_TYPES.includes(item.type)) return;
            addToMap(totalsByType[item.type], productKey(item.designNumber, item.version), Number(recordItem.quantity) || 0);
        });
    });

    return totalsByType;
}

function allocateDailyInboundToOrders(orders, dailyTotalsByType) {
    const dailyByOrderId = new Map();
    orders.forEach(order => {
        dailyByOrderId.set(String(order._id), {
            cuttingSemiQuantity: 0,
            machiningSemiQuantity: 0,
            semiQuantity: 0,
            productQuantity: 0,
            defectiveQuantity: 0
        });
    });

    const typeToField = {
        CUTTING_SEMI_PRODUCT: 'cuttingSemiQuantity',
        SEMI_PRODUCT: 'machiningSemiQuantity',
        PRODUCT: 'productQuantity',
        DEFECTIVE_PRODUCT: 'defectiveQuantity'
    };

    for (const type of PRODUCT_TYPES) {
        const availableByDesign = new Map(dailyTotalsByType[type] || []);
        const field = typeToField[type];
        orders.forEach(order => {
            (order.items || []).forEach(orderItem => {
                const designNumber = orderItem.designNumber || 'Unknown';
                const key = productKey(designNumber, orderItem.version);
                const available = availableByDesign.get(key) || 0;
                if (available <= 0) return;

                const target = Number(orderItem.quantity) || 0;
                const allocated = Math.min(available, target);
                if (allocated <= 0) return;

                const dailyEntry = dailyByOrderId.get(String(order._id));
                dailyEntry[field] += allocated;
                if (type === 'CUTTING_SEMI_PRODUCT' || type === 'SEMI_PRODUCT') {
                    dailyEntry.semiQuantity += allocated;
                }
                availableByDesign.set(key, available - allocated);
            });
        });
    }

    return dailyByOrderId;
}

function buildInboundChart(records, itemById) {
    const chart = PRODUCT_TYPES.map(type => ({
        type,
        label: CATEGORY_LABELS[type],
        quantity: 0,
        records: []
    }));
    const chartByType = new Map(chart.map(row => [row.type, row]));

    records.forEach(record => {
        (record.items || []).forEach(recordItem => {
            const item = itemById.get(String(recordItem.itemId));
            if (!item || !chartByType.has(item.type)) return;
            const quantity = Number(recordItem.quantity) || 0;
            const bucket = chartByType.get(item.type);
            bucket.quantity += quantity;
            bucket.records.push({
                recordId: record._id,
                createdAt: record.createdAt,
                itemId: recordItem.itemId,
                itemName: item.name,
                designNumber: item.designNumber,
                version: normalizeProductVersion(item.version),
                quantity,
                inboundBy: record.byUser,
                signedBy: record.signedBy,
                sizeQCBy: record.SizeQCheckedBy,
                appearanceQCBy: record.AppearanceQCheckedBy,
                description: record.description
            });
        });
    });

    return chart;
}

export async function getOverviewProductionAnalytics({ today, previousDay } = {}) {
    const todayStart = startOfDay(today);
    const todayEnd = endOfDay(todayStart);
    const previousStart = previousDay ? startOfDay(previousDay) : addDays(todayStart, -1);
    const previousEnd = endOfDay(previousStart);

    const orders = await getProgressOrders();
    const designNumbers = collectDesignNumbers(orders);
    const { itemById, itemIdsByKey, stockByType, stockByTypeByOrder } = await getItemContext(designNumbers);

    const progressByOrderId = allocateStockToOrders(orders, stockByType, itemIdsByKey, stockByTypeByOrder);

    const previousRecords = await InventoryRecord.find({
        type: 'in',
        createdAt: { $gte: previousStart, $lte: previousEnd }
    }).sort({ createdAt: 1 });

    const todayRecords = await InventoryRecord.find({
        type: 'in',
        createdAt: { $gte: todayStart, $lte: todayEnd }
    }).sort({ createdAt: 1 });

    await hydrateRecordItems([...previousRecords, ...todayRecords], itemById);

    const dailyTotalsByType = sumRecordItemsByType(previousRecords, itemById);
    const dailyByOrderId = allocateDailyInboundToOrders(orders, dailyTotalsByType);

    const orderProgress = orders
        .map(order => {
            const progress = serializeProgress(progressByOrderId.get(String(order._id)));
            const yesterday = dailyByOrderId.get(String(order._id));
            return {
                ...progress,
                yesterday: {
                    ...yesterday,
                    semiPercent: pct(yesterday.semiQuantity, progress.targetQuantity),
                    productPercent: pct(yesterday.productQuantity, progress.targetQuantity),
                    defectivePercent: pct(yesterday.defectiveQuantity, progress.targetQuantity)
                }
            };
        })
        .filter(order => (
            order.yesterday.semiQuantity > 0 ||
            order.yesterday.productQuantity > 0 ||
            order.yesterday.defectiveQuantity > 0
        ));

    return {
        dates: {
            today: todayStart.toISOString(),
            previousDay: previousStart.toISOString()
        },
        orderProgress,
        todayInbound: buildInboundChart(todayRecords, itemById)
    };
}

export async function getOrderProductionProgress(orderNumber) {
    const orders = await getProgressOrders(orderNumber);
    const targetOrder = orders.find(order => order.orderNumber === orderNumber);
    if (!targetOrder) return null;

    const designNumbers = collectDesignNumbers(orders);
    const { itemIdsByKey, stockByType, stockByTypeByOrder } = await getItemContext(designNumbers);
    const progressByOrderId = allocateStockToOrders(orders, stockByType, itemIdsByKey, stockByTypeByOrder);
    const progress = serializeProgress(progressByOrderId.get(String(targetOrder._id)));

    return {
        orderId: targetOrder._id,
        orderNumber: targetOrder.orderNumber,
        targetQuantity: progress.targetQuantity,
        completedQuantity: progress.completedQuantity,
        completedPercent: progress.completedPercent,
        items: progress.items
    };
}
