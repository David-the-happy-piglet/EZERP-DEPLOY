import xlsx from 'xlsx';
import Item from '../Items/model.js';
import inventoryRecordDAO from '../InventoryRecord/dao.js';
import { normalizeProductVersion, versionQuery } from './productVersion.js';

const TYPE_ALIASES = {
    '线割半成品': 'CUTTING_SEMI_PRODUCT',
    '线切割半成品': 'CUTTING_SEMI_PRODUCT',
    '切割半成品': 'CUTTING_SEMI_PRODUCT',
    '半成品': 'SEMI_PRODUCT',
    '机加工半成品': 'SEMI_PRODUCT',
    '成品': 'PRODUCT',
    '产品': 'PRODUCT'
};

function text(value) {
    return String(value ?? '').trim();
}

function normalize(value) {
    return text(value).replace(/\s+/g, '').toLowerCase();
}

function parseQuantity(value) {
    const quantity = Number(value);
    return Number.isFinite(quantity) ? quantity : 0;
}

function parseInventoryDate(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        return value;
    }
    if (typeof value === 'number') {
        const parsed = xlsx.SSF.parse_date_code(value);
        if (parsed) {
            return new Date(parsed.y, parsed.m - 1, parsed.d);
        }
    }
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
        return date;
    }
    return null;
}

function mapProductType(value) {
    const key = normalize(value);
    return TYPE_ALIASES[key] || null;
}

export function buildInventoryImportTemplateBuffer() {
    const headers = ['入库日期', '生产者', '产品图号', '产品版本', '产品名称', '产品类型', '产品数量', '备注', '操作人'];
    const rows = [
        headers,
        ['2026-05-22', '张三', 'DN-001', 'V1', '示例产品', '成品', 10, '示例备注', '导入账号']
    ];
    const workbook = xlsx.utils.book_new();
    const worksheet = xlsx.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = [
        { wch: 14 },
        { wch: 12 },
        { wch: 18 },
        { wch: 10 },
        { wch: 24 },
        { wch: 18 },
        { wch: 12 },
        { wch: 28 },
        { wch: 14 }
    ];
    xlsx.utils.book_append_sheet(workbook, worksheet, '批量入库模板');
    return xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

export async function batchImportInventoryRecords(source, fallbackOperator) {
    let workbook;
    if (Buffer.isBuffer(source)) {
        workbook = xlsx.read(source, { type: 'buffer', cellDates: true });
    } else {
        workbook = xlsx.readFile(source, { cellDates: true });
    }

    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    const data = xlsx.utils.sheet_to_json(worksheet, { defval: '' });

    const results = {
        recordsCreated: 0,
        totalQuantity: 0,
        errors: []
    };

    for (let index = 0; index < data.length; index++) {
        const rowNumber = index + 2;
        const row = data[index];

        try {
            const inventoryDate = parseInventoryDate(row['入库日期']);
            const producer = text(row['生产者']);
            const designNumber = text(row['产品图号']);
            const version = normalizeProductVersion(row['产品版本'] || row['版本号']);
            const itemName = text(row['产品名称']);
            const itemType = mapProductType(row['产品类型']);
            const quantity = parseQuantity(row['产品数量']);
            const remark = text(row['备注']);
            const operator = fallbackOperator || text(row['操作人']);

            if (!inventoryDate) throw new Error('入库日期无效');
            if (!producer) throw new Error('生产者不能为空');
            if (!designNumber) throw new Error('产品图号不能为空');
            if (!itemName) throw new Error('产品名称不能为空');
            if (!itemType) throw new Error('产品类型必须为：线割半成品/半成品/成品');
            if (quantity <= 0) throw new Error('产品数量必须大于 0');
            if (!operator) throw new Error('操作人不能为空');

            const item = await Item.findOne({ designNumber, type: itemType, ...versionQuery(version) });
            if (!item) {
                throw new Error(`未找到图号 ${designNumber} ${version} 且类型匹配的产品`);
            }
            if (normalize(item.name) !== normalize(itemName)) {
                throw new Error(`产品图号与产品名称不匹配，系统名称为 ${item.name}`);
            }

            const descriptionParts = [`生产者: ${producer}`];
            if (remark) descriptionParts.push(`备注: ${remark}`);

            await inventoryRecordDAO.createInventoryRecord({
                items: [{ itemId: item._id, quantity }],
                type: 'in',
                byUser: operator,
                description: descriptionParts.join('；'),
                inventoryDate
            });

            results.recordsCreated++;
            results.totalQuantity += quantity;
        } catch (error) {
            results.errors.push({
                row: rowNumber,
                error: error.message
            });
        }
    }

    return results;
}
