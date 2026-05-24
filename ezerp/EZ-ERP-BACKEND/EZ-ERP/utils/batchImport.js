import xlsx from 'xlsx';
import { v4 as uuidv4 } from 'uuid';
import Item from '../Items/model.js';
import Customer from '../Customers/model.js';
import Order from '../Orders/model.js';
import { ensureItemFolder, ensureOrderFolder } from './fileStorage.js';
import { normalizeProductVersion, versionQuery } from './productVersion.js';

function shouldCreateMachiningSemiProduct(value) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value === 'boolean') return value;
    const normalized = String(value).trim().toLowerCase();
    return !['false', '0', 'no', 'n', '否', '无', '没有', '不需要'].includes(normalized);
}

async function createMachiningSemiProductIfNeeded(product, row) {
    if (!product || product.type !== 'PRODUCT' || !product.designNumber) return;
    if (!shouldCreateMachiningSemiProduct(row['是否有机加工半成品'])) return;

    const existingSemi = await Item.findOne({
        designNumber: product.designNumber,
        type: 'SEMI_PRODUCT',
        ...versionQuery(product.version)
    });
    if (existingSemi) return;

    const semiProduct = new Item({
        _id: uuidv4(),
        name: product.name,
        designNumber: product.designNumber,
        version: normalizeProductVersion(product.version),
        type: 'SEMI_PRODUCT',
        quantity: 0,
        standard: product.standard,
        size: product.size,
        description: product.description || `由产品 [${product.designNumber}] 批量导入自动创建机加工半成品`,
        folderPath: product.folderPath
    });
    await semiProduct.save();
}

/**
 * 批量导入订单工具
 * @param {string|Buffer} source - Excel文件路径或Buffer
 */
export async function batchImportOrders(source) {
    try {
        // 1. 读取Excel文件
        let workbook;
        if (Buffer.isBuffer(source)) {
            workbook = xlsx.read(source, { type: 'buffer', cellDates: true });
        } else {
            workbook = xlsx.readFile(source, { cellDates: true });
        }
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const data = xlsx.utils.sheet_to_json(worksheet);

        console.log(`开始处理 ${data.length} 条数据...`);

        const results = {
            itemsCreated: 0,
            customersCreated: 0,
            ordersCreated: 0,
            skippedOrders: 0,
            errors: []
        };

        // 按任务单号分组处理数据，因为一个订单可能包含多个产品
        const orderGroups = {};
        for (const row of data) {
            const orderNumber = String(row['任务单号'] || '').replace(/\s+/g, '');
            if (!orderNumber) continue;
            if (!orderGroups[orderNumber]) {
                orderGroups[orderNumber] = [];
            }
            orderGroups[orderNumber].push(row);
        }

        for (const orderNumber in orderGroups) {
            try {
                const rows = orderGroups[orderNumber];
                const firstRow = rows[0];

                // 1. 处理客户 (对应 CompanyNickname)
                const customerNickname = String(firstRow['客户名称'] || '').trim();
                if (!customerNickname) {
                    throw new Error('客户名称不能为空');
                }

                let customer = await Customer.findOne({ CompanyNickname: customerNickname });
                if (!customer) {
                    customer = new Customer({
                        _id: `CUST-${uuidv4().substring(0, 8)}`,
                        companyName: customerNickname, // 暂用简称充当全称
                        CompanyNickname: customerNickname,
                        name: '待补全',
                        department: '待补全',
                        position: '待补全',
                        address: '待补全',
                        phone: ''
                    });
                    await customer.save();
                    results.customersCreated++;
                    console.log(`创建新客户: ${customerNickname}`);
                }

                // 2. 处理产品和订单项
                const orderItems = [];
                for (const row of rows) {
                    const designNumber = String(row['产品图号'] || '').trim();
                    const itemName = String(row['产品名称'] || '').trim();
                    
                    if (!designNumber) continue;

                    // 保持旧版导入行为：批量导入订单仍按产品图号查找已有产品，不要求 Excel 提供版本号。
                    let item = await Item.findOne({ designNumber });
                    if (!item) {
                        const folderPath = ensureItemFolder(designNumber);
                        item = new Item({
                            _id: uuidv4(),
                            name: itemName || '未命名产品',
                            designNumber: designNumber,
                            version: 'V1',
                            type: row['产品类型'] === '产品' ? 'PRODUCT' : 'OTHER',
                            quantity: 0,
                            standard: String(row['材质'] || '').trim(),
                            size: String(row['外形尺寸'] || '').trim(),
                            description: `电镀要求: ${row['电镀要求'] || '无'}; 螺套要求: ${row['钢丝螺套安装要求'] || '无'}`,
                            folderPath: folderPath
                        });
                        await item.save();
                        await createMachiningSemiProductIfNeeded(item, row);
                        results.itemsCreated++;
                        console.log(`创建新产品: ${itemName} (${designNumber})`);
                    } else if (item.type === 'PRODUCT') {
                        await createMachiningSemiProductIfNeeded(item, row);
                    }
                    const version = normalizeProductVersion(item.version);

                    // 添加到订单项列表
                    orderItems.push({
                        itemId: item._id,
                        itemName: itemName || item.name,
                        designNumber: designNumber,
                        version,
                        quantity: parseInt(row['数量']) || 1,
                        dispatchedQuantity: 0,
                        price: 0 // Excel中没有单价信息，默认为0
                    });
                }

                // 3. 处理订单
                let order = await Order.findOne({ orderNumber });
                if (!order) {
                    // 解析日期
                    const receivedDate = firstRow['下发日期'] instanceof Date ? firstRow['下发日期'] : new Date();
                    const dueDate = firstRow['交付日期'] instanceof Date ? firstRow['交付日期'] : new Date();
                    const orderFolder = ensureOrderFolder(orderNumber);

                    order = new Order({
                        _id: `ORD-${uuidv4().substring(0, 8)}`,
                        orderNumber: orderNumber,
                        customerId: customer._id,
                        description: (firstRow['产品名称'] || '批量导入') + (rows.length > 1 ? `等${rows.length}件商品` : ''),
                        items: orderItems,
                        totalAmount: 0, 
                        receivedDate: receivedDate,
                        dueDate: dueDate,
                        shippingAddress: customer.address || '待补全',
                        status: 'PENDING',
                        paymentStatus: 'PENDING',
                        orderImage: orderFolder
                    });
                    // 计算总金额 (虽然价格是0)
                    order.totalAmount = order.items.reduce((sum, it) => sum + (it.price * it.quantity), 0);
                    await order.save();
                    await Item.updateMany(
                        {
                            $or: [
                                { _id: { $in: orderItems.map(item => item.itemId) } },
                                { designNumber: { $in: orderItems.map(item => item.designNumber).filter(Boolean) } }
                            ]
                        },
                        { $set: { folderPath: orderFolder } }
                    );
                    results.ordersCreated++;
                    console.log(`创建新订单: ${orderNumber}`);
                } else {
                    results.skippedOrders++;
                    console.log(`订单已存在，跳过: ${orderNumber}`);
                }

            } catch (error) {
                console.error(`处理订单 ${orderNumber} 时出错:`, error);
                results.errors.push({ orderNumber, error: error.message });
            }
        }

        console.log('导入处理结束');
        return results;
    } catch (err) {
        console.error('读取Excel文件失败:', err);
        throw err;
    }
}
