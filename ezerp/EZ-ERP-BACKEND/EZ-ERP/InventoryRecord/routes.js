import express from 'express';
import multer from 'multer';
import inventoryRecordDAO from './dao.js';
import itemDAO from '../Items/dao.js';
import Item from '../Items/model.js';
import orderDAO from '../Orders/dao.js';
import messageDAO from '../Messages/dao.js';
import { saveFile } from '../utils/fileStorage.js';
import { verifyRole } from '../middleware/roleVerify.js';
import { UserRole } from '../Users/schema.js';
import { getOverviewProductionAnalytics, getOrderProductionProgress } from '../utils/productionAnalytics.js';
import { normalizeProductVersion, versionQuery } from '../utils/productVersion.js';

const router = express.Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 50 * 1024 * 1024 // 50MB limit
    }
});

// Create a new inventory record
router.post('/', async (req, res) => {
    try {
        const { items, type, byUser, description, orderId, producer, producerType } = req.body;
        
        // Validate required fields
        if (!items || !Array.isArray(items) || items.length === 0 || !type || !byUser) {
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: items (array), type, byUser'
            });
        }

        // Validate items structure
        for (const item of items) {
            if (!item.itemId || !item.quantity) {
                return res.status(400).json({
                    success: false,
                    message: 'Each item must have itemId and quantity'
                });
            }
            if (item.quantity <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Quantity must be greater than 0'
                });
            }
        }

        // Validate type
        if (!['in', 'out'].includes(type)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid type. Must be "in" or "out"'
            });
        }

        const records = await Promise.all(items.map(item => inventoryRecordDAO.createInventoryRecord({
            items: [item],
            type,
            byUser,
            description,
            orderId,
            producer,
            producerType
        })));

        res.status(201).json({
            success: true,
            message: records.length === 1
                ? 'Inventory record created successfully'
                : `${records.length} inventory records created successfully`,
            data: records.length === 1 ? records[0] : records,
            records
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get all inventory records
router.get('/', async (req, res) => {
    try {
        const records = await inventoryRecordDAO.getAllInventoryRecords();
        res.json({
            success: true,
            data: records
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get inventory records with pagination
router.get('/paginated', async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));
        const filters = {};

        // Add filters if provided
        if (req.query.itemId) filters['items.itemId'] = req.query.itemId;
        if (req.query.type && ['in', 'out'].includes(req.query.type)) filters.type = req.query.type;
        if (req.query.byUser) filters.byUser = req.query.byUser;

        const result = await inventoryRecordDAO.getInventoryRecordsPaginated(page, limit, filters);
        
        res.json({
            success: true,
            data: result.records,
            pagination: result.pagination
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

router.get('/overview/production', async (req, res) => {
    try {
        const data = await getOverviewProductionAnalytics({
            today: req.query.today,
            previousDay: req.query.previousDay
        });
        res.json({
            success: true,
            data
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

router.get('/production/:orderNumber', async (req, res) => {
    try {
        const data = await getOrderProductionProgress(req.params.orderNumber);
        if (!data) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }
        res.json({
            success: true,
            data
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get inventory record by ID
router.get('/:id', async (req, res) => {
    try {
        const record = await inventoryRecordDAO.getInventoryRecordById(req.params.id);
        
        if (!record) {
            return res.status(404).json({
                success: false,
                message: 'Inventory record not found'
            });
        }

        res.json({
            success: true,
            data: record
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get inventory records by item ID
router.get('/item/:itemId', async (req, res) => {
    try {
        const records = await inventoryRecordDAO.getInventoryRecordsByItemId(req.params.itemId);
        res.json({
            success: true,
            data: records
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get current inventory quantity for an item
router.get('/item/:itemId/quantity', async (req, res) => {
    try {
        const quantity = await inventoryRecordDAO.getCurrentInventoryQuantity(req.params.itemId);
        res.json({
            success: true,
            data: { itemId: req.params.itemId, currentQuantity: quantity }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get inventory movement summary for an item
router.get('/item/:itemId/summary', async (req, res) => {
    try {
        const summary = await inventoryRecordDAO.getInventoryMovementSummary(req.params.itemId);
        res.json({
            success: true,
            data: summary
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get inventory records by type
router.get('/type/:type', async (req, res) => {
    try {
        const records = await inventoryRecordDAO.getInventoryRecordsByType(req.params.type);
        res.json({
            success: true,
            data: records
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get inventory records by user
router.get('/user/:userId', async (req, res) => {
    try {
        const records = await inventoryRecordDAO.getInventoryRecordsByUser(req.params.userId);
        res.json({
            success: true,
            data: records
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Get inventory records by date range
router.get('/date-range/:startDate/:endDate', async (req, res) => {
    try {
        const { startDate, endDate } = req.params;
        const records = await inventoryRecordDAO.getInventoryRecordsByDateRange(startDate, endDate);
        res.json({
            success: true,
            data: records
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Update inventory record
router.put('/:id', async (req, res) => {
    try {
        const { quantity, type, description } = req.body;
        
        // Validate type if provided
        if (type && !['in', 'out'].includes(type)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid type. Must be "in" or "out"'
            });
        }

        // Validate quantity if provided
        if (quantity && quantity <= 0) {
            return res.status(400).json({
                success: false,
                message: 'Quantity must be greater than 0'
            });
        }

        const record = await inventoryRecordDAO.updateInventoryRecord(req.params.id, req.body);
        
        if (!record) {
            return res.status(404).json({
                success: false,
                message: 'Inventory record not found'
            });
        }

        res.json({
            success: true,
            message: 'Inventory record updated successfully',
            data: record
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Delete inventory record
router.delete('/:id', async (req, res) => {
    try {
        const record = await inventoryRecordDAO.deleteInventoryRecord(req.params.id);
        
        if (!record) {
            return res.status(404).json({
                success: false,
                message: 'Inventory record not found'
            });
        }

        res.json({
            success: true,
            message: 'Inventory record deleted successfully',
            data: record
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Bulk create inventory records
router.post('/bulk', async (req, res) => {
    try {
        const { records } = req.body;
        
        if (!Array.isArray(records) || records.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Records array is required and must not be empty'
            });
        }

        // Validate each record
        for (const record of records) {
            if (!record.itemId || !record.quantity || !record.type || !record.byUser) {
                return res.status(400).json({
                    success: false,
                    message: 'Each record must have itemId, quantity, type, and byUser fields'
                });
            }
            
            if (!['in', 'out'].includes(record.type)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid type in one or more records. Must be "in" or "out"'
                });
            }
            
            if (record.quantity <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Quantity must be greater than 0 in all records'
                });
            }
        }

        const createdRecords = await inventoryRecordDAO.bulkCreateInventoryRecords(records);
        
        res.status(201).json({
            success: true,
            message: `${createdRecords.length} inventory records created successfully`,
            data: createdRecords
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

router.patch('/:id/sign', async (req, res) => {
    try {
        const { signedBy } = req.body;
        if (!signedBy) {
            return res.status(400).json({
                success: false,
                message: 'Signed by is required'
            });
        }
        const record = await inventoryRecordDAO.getInventoryRecordById(req.params.id);
        if (!record) {
            return res.status(404).json({
                success: false,
                message: 'Inventory record not found'
            });
        }

        // Check if the operation would result in negative stock for outbound records
        if (record.type === 'out') {
            for (const item of record.items) {
                const itemData = await itemDAO.getItemById(item.itemId);
                if (!itemData || itemData.quantity < item.quantity) {
                    return res.status(400).json({
                        success: false,
                        message: `库存不足，无法进行出库操作：${itemData ? itemData.name : '未知物品'}`
                    });
                }
            }
        }

        // Check if QC is required (for stock-ins)
        if (record.type === 'in' && (!record.SizeQChecked || !record.AppearanceQChecked)) {
            // Check if ALL items in this record are types that don't need QC
            const itemDetails = await Promise.all(record.items.map(item => itemDAO.getItemById(item.itemId)));
            const noQCRequiredTypes = ['DEFECTIVE_PRODUCT', 'CUTTING_SEMI_PRODUCT', 'MATERIAL','OTHER'];
            const allNoQCRequired = itemDetails.every(item => item && noQCRequiredTypes.includes(item.type));
            
            if (!allNoQCRequired) {
                return res.status(400).json({
                    success: false,
                    message: '该入库记录必须完成尺寸质检和外观质检后才能确认。'
                });
            }
        }

        const updatedRecord = await inventoryRecordDAO.signInventoryRecord(req.params.id, signedBy);
        
        for (const item of updatedRecord.items) {
            try {
                // If it's an 'in' record, we increase inventory (itemDAO.updateItemQuantity subtracts, so we use negative of negative for 'in')
                // Wait, let's check itemDAO.updateItemQuantity behavior.
                const quantityChange = updatedRecord.type === 'in' ? item.quantity : (item.quantity * -1);
                await itemDAO.updateItemQuantity(item.itemId, quantityChange);
            } catch (error) {
                return res.status(500).json({
                    success: false,
                    message: 'Error updating item quantity'
                });
            }
        }

        // If this record is tied to an order and it's a stock-out, update order's dispatched quantity
        if (updatedRecord.orderId && updatedRecord.type === 'out') {
            try {
                const order = await orderDAO.updateDispatchedQuantities(updatedRecord.orderId, updatedRecord.items);
                
                // Fetch item details for the message
                const itemDetailsPromises = updatedRecord.items.map(async (item) => {
                    try {
                        const itemData = await itemDAO.getItemById(item.itemId);
                        const typeLabels = {
                            'PRODUCT': '成品',
                            'MATERIAL': '原料',
                            'CUTTING_SEMI_PRODUCT': '线切割半成品',
                            'SEMI_PRODUCT': '机加工半成品',
                            'DEFECTIVE_PRODUCT': '不合格品',
                            'RESERVED_PRODUCT': '备品',
                            'OTHER': '其他'
                        };
                        const typeLabel = typeLabels[itemData.type] || itemData.type;
                        return `${itemData.name} (图号: ${itemData.designNumber || '-'} ${normalizeProductVersion(itemData.version)}) [${typeLabel}] x ${item.quantity}`;
                    } catch (err) {
                        return `物品ID: ${item.itemId} x ${item.quantity}`;
                    }
                });
                const itemsList = await Promise.all(itemDetailsPromises);

                // Create message notification for confirmed shipment
                const messageData = {
                    _id: `MSG-${Date.now()}`,
                    messageType: 'order dispatch',
                    messageTitle: `${signedBy} 确认了订单发货`,
                    messageContent: `订单号: ${order.orderNumber} 的发货申请已确认完成。\n\n发货清单：\n${itemsList.join('\n')}`,
                    postedBy: signedBy,
                    orderRelated: true,
                    orderNumber: order.orderNumber
                };
                await messageDAO.createMessage(messageData);
            } catch (error) {
                console.error('Error updating order dispatched quantities or creating message:', error);
                // We don't fail the whole request here, but maybe we should log it
            }
        }

        res.json({
            success: true,
            message: 'Inventory record signed successfully',
            data: updatedRecord
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

router.patch('/:id/finance-confirm', verifyRole([UserRole.FINANCE, UserRole.ADMIN]), async (req, res) => {
    try {
        const { financeConfirmedBy } = req.body;
        if (!financeConfirmedBy) {
            return res.status(400).json({
                success: false,
                message: 'Finance confirmer is required'
            });
        }
        const record = await inventoryRecordDAO.financeConfirmInventoryRecord(req.params.id, financeConfirmedBy);
        if (!record) {
            return res.status(404).json({
                success: false,
                message: 'Inventory record not found'
            });
        }
        res.json({
            success: true,
            message: 'Inventory record finance confirmed successfully',
            data: record
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Size QC check inventory record
router.patch('/:id/qc-check', verifyRole([UserRole.QC, UserRole.ADMIN]), async (req, res) => {
    try {
        const { qcUser, items, rejectedItems, description, filePath } = req.body;
        
        if (!qcUser || !items || !Array.isArray(items)) {
            return res.status(400).json({
                success: false,
                message: 'qcUser and items (array) are required'
            });
        }

        const record = await inventoryRecordDAO.sizeQCCheckInventoryRecord(req.params.id, { 
            qcUser, 
            items, 
            rejectedItems,
            filePath, 
            QCDescription: description 
        });

        await autoStockInRejectedItems(record, rejectedItems, qcUser, '尺寸质检');

        // Check if both QCs are complete to send message
        if (record.SizeQChecked && record.AppearanceQChecked) {
            await sendCombinedQCMessage(record, rejectedItems, 'size');
        }

        res.json({
            success: true,
            message: 'Size QC check completed successfully',
            data: record
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

// Appearance QC check inventory record
router.patch('/:id/appearance-qc-check', verifyRole([UserRole.QC, UserRole.ADMIN]), async (req, res) => {
    try {
        const { qcUser, items, rejectedItems, description } = req.body;
        
        if (!qcUser || !items || !Array.isArray(items)) {
            return res.status(400).json({
                success: false,
                message: 'qcUser and items (array) are required'
            });
        }

        const record = await inventoryRecordDAO.appearanceQCCheckInventoryRecord(req.params.id, { 
            qcUser, 
            items, 
            rejectedItems,
            description 
        });

        await autoStockInRejectedItems(record, rejectedItems, qcUser, '外观质检');

        // Check if both QCs are complete to send message
        if (record.SizeQChecked && record.AppearanceQChecked) {
            await sendCombinedQCMessage(record, rejectedItems, 'appearance');
        }

        res.json({
            success: true,
            message: 'Appearance QC check completed successfully',
            data: record
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

async function autoStockInRejectedItems(record, rejectedItems, qcUser, qcStep) {
    const rejected = (rejectedItems || []).filter(item => Number(item.rejectedQuantity) > 0);
    if (rejected.length === 0) return;

    for (const rejectedItem of rejected) {
        const sourceItem = await itemDAO.getItemById(rejectedItem.itemId);
        if (!sourceItem) continue;

        let defectiveItem = await Item.findOne({
            designNumber: sourceItem.designNumber,
            type: 'DEFECTIVE_PRODUCT',
            ...versionQuery(sourceItem.version)
        });

        if (!defectiveItem) {
            defectiveItem = await itemDAO.createItem({
                name: sourceItem.name,
                designNumber: sourceItem.designNumber,
                version: normalizeProductVersion(sourceItem.version),
                type: 'DEFECTIVE_PRODUCT',
                quantity: 0,
                size: sourceItem.size,
                standard: sourceItem.standard,
                description: `由 ${sourceItem.name} 质检不良自动创建`,
                folderPath: sourceItem.folderPath
            });
        }

        const quantity = Number(rejectedItem.rejectedQuantity) || 0;
        await inventoryRecordDAO.createInventoryRecord({
            items: [{ itemId: defectiveItem._id, quantity }],
            type: 'in',
            byUser: qcUser,
            description: `${qcStep}不良品自动入库；来源记录: ${record._id}${rejectedItem.reason ? `；原因: ${rejectedItem.reason}` : ''}`,
            signed: true,
            signedBy: qcUser,
            SizeQChecked: true,
            SizeQCheckedBy: qcUser,
            AppearanceQChecked: true,
            AppearanceQCheckedBy: qcUser
        });
        await itemDAO.updateItemQuantity(defectiveItem._id, quantity);
    }
}

async function sendCombinedQCMessage(record, currentRejectedItems, currentStep) {
    try {
        let orderNumber = record.orderId;
        if (record.orderId) {
            const order = await orderDAO.getOrderById(record.orderId);
            if (order) orderNumber = order.orderNumber;
        }

        const messageData = {
            _id: `MSG-${Date.now()}`,
            messageType: 'qc check',
            messageTitle: `入库记录质检全流程完成 - ${record.byUser} 的申请`,
            messageContent: `该入库记录已完成尺寸质检和外观质检。\n\n` +
                           `尺寸质检人: ${record.SizeQCheckedBy}\n` +
                           `外观质检人: ${record.AppearanceQCheckedBy}\n\n`,
            postedBy: record.SizeQCheckedBy === record.AppearanceQCheckedBy ? record.SizeQCheckedBy : `${record.SizeQCheckedBy}/${record.AppearanceQCheckedBy}`,
            orderRelated: !!record.orderId,
            orderNumber: orderNumber
        };

        if (record.SizeQCDescription) {
            messageData.messageContent += `尺寸质检备注: ${record.SizeQCDescription}\n`;
        }
        if (record.AppearanceQCDescription) {
            messageData.messageContent += `外观质检备注: ${record.AppearanceQCDescription}\n`;
        }

        // Note: rejectedItems is only what was rejected in the CURRENT step.
        // If we want a full history of rejections, we'd need to store that in the record.
        // For now, we'll just indicate if the final step had rejections or just list the final items.
        // Fetch item details for names/design numbers
        const finalItemsPromises = record.items.map(async (item) => {
            try {
                const itemData = await itemDAO.getItemById(item.itemId);
                const typeLabels = {
                    'PRODUCT': '成品',
                    'MATERIAL': '原料',
                    'CUTTING_SEMI_PRODUCT': '线切割半成品',
                    'SEMI_PRODUCT': '机加工半成品',
                    'DEFECTIVE_PRODUCT': '不合格品',
                    'RESERVED_PRODUCT': '备品',
                    'OTHER': '其他'
                };
                const typeLabel = typeLabels[itemData.type] || itemData.type;
                return `${itemData.name} (图号: ${itemData.designNumber || '-'} ${normalizeProductVersion(itemData.version)}) [${typeLabel}]: 最终合格数量 ${item.quantity}`;
            } catch (err) {
                return `物品ID: ${item.itemId}: 最终合格数量 ${item.quantity}`;
            }
        });

        const finalItemsList = await Promise.all(finalItemsPromises);
        messageData.messageContent += `\n最终合格入库物品清单：\n${finalItemsList.join('\n')}`;

        await messageDAO.createMessage(messageData);
    } catch (error) {
        console.error('Error sending combined QC message:', error);
    }
}

// Upload QC report
router.post('/:id/upload-qc-report', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded' });
        }
        
        // Save file to inventory_records subfolder
        const savedFile = await saveFile(req.file, 'inventory_records');
        
        res.json({
            success: true,
            filePath: savedFile.path
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

export default router;
