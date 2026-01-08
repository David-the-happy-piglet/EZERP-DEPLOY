/**
 * 导入 Excel 订单脚本
 * 使用方式: node import_excel.js <excel文件路径>
 * 例如: node import_excel.js ./orders.xlsx
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { batchImportOrders } from './EZ-ERP/utils/batchImport.js';

dotenv.config();

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/ez-erp';
const filePath = process.argv[2];

if (!filePath) {
    console.error('❌ 请提供 Excel 文件路径');
    process.exit(1);
}

async function run() {
    try {
        console.log('🔗 正在连接数据库...');
        await mongoose.connect(mongoUri);
        console.log('✅ 数据库连接成功');

        const results = await batchImportOrders(filePath);
        
        console.log('\n--- 导入结果汇总 ---');
        console.log(`✅ 新建产品: ${results.itemsCreated}`);
        console.log(`✅ 新建客户: ${results.customersCreated}`);
        console.log(`✅ 新建订单: ${results.ordersCreated}`);
        console.log(`⏭️ 跳过已存在订单: ${results.skippedOrders}`);
        
        if (results.errors.length > 0) {
            console.log(`\n❌ 出错详情 (${results.errors.length} 条):`);
            results.errors.forEach(err => {
                console.log(`- 订单 ${err.orderNumber}: ${err.error}`);
            });
        }
        
    } catch (err) {
        console.error('❌ 运行失败:', err);
    } finally {
        await mongoose.disconnect();
        process.exit(0);
    }
}

run();

