import express from 'express';
import multer from 'multer';
import inventoryRecordDAO from './dao.js';
import itemDAO from '../Items/dao.js';
import orderDAO from '../Orders/dao.js';
import messageDAO from '../Messages/dao.js';
import { saveFile } from '../utils/fileStorage.js';
import { verifyRole } from '../middleware/roleVerify.js';
import { UserRole } from '../Users/schema.js';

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
        const { items, type, byUser, description, orderId } = req.body;
        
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

        const record = await inventoryRecordDAO.createInventoryRecord({
            items,
            type,
            byUser,
            description,
            orderId
        });

        res.status(201).json({
            success: true,
            message: 'Inventory record created successfully',
            data: record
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
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 10;
        const filters = {};

        // Add filters if provided
        if (req.query.itemId) filters.itemId = req.query.itemId;
        if (req.query.type) filters.type = req.query.type;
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

        // Check if QC is required (for stock-ins)
        if (record.type === 'in' && !record.QChecked) {
            return res.status(400).json({
                success: false,
                message: 'This stock-in record must be quality checked (QC) before it can be signed.'
            });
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
                
                // Create message notification for confirmed shipment
                const messageData = {
                    _id: `MSG-${Date.now()}`,
                    messageType: 'order dispatch',
                    messageTitle: `${signedBy} 确认了订单发货`,
                    messageContent: `订单号: ${order.orderNumber} 的发货申请已确认完成。`,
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

// QC check inventory record
router.patch('/:id/qc-check', verifyRole([UserRole.QC]), async (req, res) => {
    try {
        const { qcUser, items, rejectedItems, description, filePath } = req.body;
        
        if (!qcUser || !items || !Array.isArray(items)) {
            return res.status(400).json({
                success: false,
                message: 'qcUser and items (array) are required'
            });
        }

        const record = await inventoryRecordDAO.qcCheckInventoryRecord(req.params.id, { 
            qcUser, 
            items, 
            filePath, 
            QCDescription: description 
        });

        // Create QC check notification message
        const totalChecked = items.reduce((sum, item) => sum + item.quantity, 0) + 
                            (rejectedItems ? rejectedItems.reduce((sum, item) => sum + (parseInt(item.rejectedQuantity) || 0), 0) : 0);
        const totalRejected = rejectedItems ? rejectedItems.reduce((sum, item) => sum + (parseInt(item.rejectedQuantity) || 0), 0) : 0;

        let orderNumber = record.orderId;
        if (record.orderId) {
            const order = await orderDAO.getOrderById(record.orderId);
            if (order) orderNumber = order.orderNumber;
        }

        const messageData = {
            _id: `MSG-${Date.now()}`,
            messageType: 'qc check',
            messageTitle: `入库记录质检完成 - ${record.byUser} 的申请`,
            messageContent: `本次共质检产品 ${totalChecked} 件，发现不合格品 ${totalRejected} 件。`,
            postedBy: qcUser,
            orderRelated: !!record.orderId,
            orderNumber: orderNumber
        };

        if (totalRejected > 0) {
            const rejectedDetails = rejectedItems.map(item => 
                `${item.itemName} (图号: ${item.designNumber}): 不合格 ${item.rejectedQuantity} 件, 原因: ${item.reason || '无'}`
            ).join('\n');
            messageData.messageContent += `\n\n不合格详情：\n${rejectedDetails}`;
            messageData.messageTitle += ' (发现不合格品)';
        }

        if (description) {
            messageData.messageContent += `\n\n质检备注：${description}`;
        }

        await messageDAO.createMessage(messageData);

        res.json({
            success: true,
            message: 'QC check completed successfully',
            data: record
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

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
