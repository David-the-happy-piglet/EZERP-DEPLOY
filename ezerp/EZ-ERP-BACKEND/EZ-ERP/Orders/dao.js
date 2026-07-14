import Order from './model.js';
import Item from '../Items/model.js';
import { OrderStatus, PaymentStatus, FeedbackStatus, ProcessStepType } from './schema.js';
import { ensureItemFolder, ensureOrderFolder } from '../utils/fileStorage.js';
import { v4 as uuidv4 } from 'uuid';
import { normalizeProductVersion, versionQuery } from '../utils/productVersion.js';

class OrderDAO {
    getTemplateProductionProcess(updatedBy = '') {
        return [
            ProcessStepType.CUTTING,
            ProcessStepType.MACHINING,
            ProcessStepType.SURFACE,
            ProcessStepType.SECONDARY_MACHINING,
            ProcessStepType.WIRE_THREAD_INSERT
        ].map((type, index) => ({
            _id: uuidv4(),
            type,
            sequence: index + 1,
            updatedBy,
            updatedAt: new Date()
        }));
    }

    normalizeProductionProcess(steps = [], updatedBy = '') {
        return steps.map((step, index) => ({
            _id: step._id || uuidv4(),
            type: step.type,
            sequence: Number(step.sequence) || index + 1,
            cuttingInfo: step.cuttingInfo || {},
            machiningInfo: step.machiningInfo || {},
            surfaceInfo: step.surfaceInfo || {},
            secondaryMachiningInfo: step.secondaryMachiningInfo || {},
            wireThreadInsertInfo: step.wireThreadInsertInfo || {},
            updatedBy: step.updatedBy || updatedBy,
            updatedAt: new Date()
        })).sort((a, b) => a.sequence - b.sequence);
    }

    hasSupplementInfo(step) {
        const infoByType = {
            [ProcessStepType.CUTTING]: step.cuttingInfo,
            [ProcessStepType.MACHINING]: step.machiningInfo,
            [ProcessStepType.SECONDARY_MACHINING]: step.secondaryMachiningInfo,
            [ProcessStepType.SURFACE]: step.surfaceInfo,
            [ProcessStepType.WIRE_THREAD_INSERT]: step.wireThreadInsertInfo
        };
        const info = infoByType[step.type] || {};
        return Object.values(info).some(value => value !== undefined && value !== null && value !== '');
    }

    deriveOrderStatus(order) {
        if (!order || order.status === OrderStatus.CANCELLED || order.status === OrderStatus.BIDDING) {
            return order?.status;
        }

        const items = order.items || [];
        if (items.length > 0 && items.every(item => item.customerAccepted)) {
            return OrderStatus.COMPLETED;
        }
        if (items.some(item => (item.productionProcess || []).some(step => this.hasSupplementInfo(step)))) {
            return OrderStatus.SHIPPED;
        }
        if (items.some(item => (item.productionProcess || []).length > 0)) {
            return OrderStatus.PROCESSING;
        }
        return OrderStatus.PENDING;
    }

    async saveWithAutoStatus(order) {
        order.status = this.deriveOrderStatus(order) || OrderStatus.PENDING;
        order.updatedAt = new Date();
        await order.save();
        return order;
    }

    async syncOrderItemFolders(order) {
        const folderPath = ensureOrderFolder(order.orderNumber);
        return folderPath;
    }

    async findItemByDesignVersion(designNumber, version, type = 'PRODUCT') {
        if (!designNumber) return null;
        return await Item.findOne({
            designNumber,
            type,
            ...versionQuery(version)
        });
    }

    async createSemiProductForVersionIfNeeded(product, orderFolder) {
        if (!product || product.type !== 'PRODUCT' || !product.designNumber) return null;
        const version = normalizeProductVersion(product.version);
        const existing = await this.findItemByDesignVersion(product.designNumber, version, 'SEMI_PRODUCT');
        if (existing) return existing;

        const semiProduct = new Item({
            _id: uuidv4(),
            name: product.name,
            designNumber: product.designNumber,
            version,
            type: 'SEMI_PRODUCT',
            quantity: 0,
            size: product.size,
            standard: product.standard,
            description: product.description || `由产品 [${product.designNumber}] ${version} 自动创建机加工半成品`,
            folderPath: product.folderPath || ensureItemFolder(product.designNumber),
            orderNumber: product.orderNumber || ''
        });
        return await semiProduct.save();
    }

    async resolveOrderItem(item, orderFolder, orderNumber = '') {
        const version = normalizeProductVersion(item.version);
        const baseItem = item.itemId ? await Item.findById(item.itemId) : null;
        const designNumber = item.designNumber || baseItem?.designNumber;
        const type = baseItem?.type || item.itemType || 'PRODUCT';

        if (!designNumber) {
            throw new Error('Each item must have a 图号');
        }

        let effectiveItem = baseItem;
        if (type === 'PRODUCT') {
            effectiveItem = await this.findItemByDesignVersion(designNumber, version, type);
            if (!effectiveItem && baseItem) {
                effectiveItem = new Item({
                    _id: uuidv4(),
                    name: item.itemName || baseItem.name,
                    designNumber,
                    version,
                    type: baseItem.type,
                    quantity: 0,
                    size: baseItem.size,
                    standard: baseItem.standard,
                    description: baseItem.description || `由产品 [${designNumber}] ${version} 自动创建`,
                    folderPath: orderFolder || baseItem.folderPath || ensureItemFolder(designNumber),
                    orderNumber: orderNumber || item.orderNumber || baseItem.orderNumber || ''
                });
                await effectiveItem.save();
                await this.createSemiProductForVersionIfNeeded(effectiveItem, orderFolder);
            }
        }

        if (!effectiveItem && item.itemId) {
            effectiveItem = await Item.findById(item.itemId);
        }
        if (!effectiveItem) {
            throw new Error(`未找到图号 ${designNumber} ${version} 的产品`);
        }
        if (!effectiveItem.version) {
            effectiveItem.version = version;
            await effectiveItem.save();
        }

        return {
            itemId: effectiveItem._id,
            itemName: item.itemName || effectiveItem.name,
            designNumber,
            version,
            quantity: item.quantity,
            dispatchedQuantity: item.dispatchedQuantity || 0,
            price: item.price,
            customerAccepted: item.customerAccepted || false,
            customerAcceptedAt: item.customerAcceptedAt,
            customerFeedback: item.customerFeedback || [],
            productionProcess: this.normalizeProductionProcess(item.productionProcess || [])
        };
    }

    async resolveOrderItems(items, orderFolder, orderNumber = '') {
        const resolved = [];
        for (const item of items) {
            resolved.push(await this.resolveOrderItem(item, orderFolder, orderNumber));
        }
        return resolved;
    }

    // Create a new order
    async createOrder(orderData) {
        try {
            // Validate required fields
            if (!orderData.description || !orderData.customerId || !orderData.items || !orderData.customerId || !orderData.dueDate) {
                throw new Error('Order description, customer ID, items, due date are required');
            }

            // Validate items array
            if (!Array.isArray(orderData.items) || orderData.items.length === 0) {
                throw new Error('Order must contain at least one item');
            }
            // Validate each item has itemId (items should already be created in frontend)
            for (const item of orderData.items) {
                if (!item.itemId) {
                    throw new Error('Each item must have an itemId');
                }
                if (!item.itemName) {
                    throw new Error('Each item must have an itemName');
                }
                if (!item.designNumber) {
                    throw new Error('Each item must have a 图号');
                }
                if (!item.quantity || item.quantity < 1) {
                    throw new Error('Each item must have a valid quantity (>= 1)');
                }
                if (item.price === undefined || item.price < 0) {
                    throw new Error('Each item must have a valid price (>= 0)');
                }
            }
            // orderImage should already be set to the relative path from the upload route
            // Validate each item
            const orderFolder = ensureOrderFolder(orderData.orderNumber);
            const resolvedItems = await this.resolveOrderItems(orderData.items, orderFolder, orderData.orderNumber);
            const order = new Order({
                ...orderData,
                items: resolvedItems,
                orderImage: orderData.orderImage || orderFolder,
                _id: orderData._id || `ORD-${uuidv4().substring(0, 8)}`,
                status: OrderStatus.PENDING,
                paymentStatus: orderData.paymentStatus || PaymentStatus.PENDING,
                createdAt: new Date(),
                updatedAt: new Date()
            });
            const savedOrder = await this.saveWithAutoStatus(order);
            await this.syncOrderItemFolders(savedOrder);
            return savedOrder;
        } catch (error) {
            throw new Error(`Error creating order: ${error.message}`);
        }
    }

    // Add a new item to an existing order and recalculate totalAmount
    async addItemToOrder(orderId, itemData) {
        try {
            if (!itemData || !itemData.itemId || !itemData.itemName || !itemData.designNumber) {
                throw new Error('Item itemId, itemName, and 图号 are required');
            }
            if (itemData.price < 0) {
                throw new Error('Item price cannot be negative');
            }

            if (itemData.quantity < 1) {
                throw new Error('Item quantity must be at least 1');
            }

            const order = await Order.findById(orderId);
            if (!order) {
                throw new Error('Order not found');
            }

            const orderFolder = ensureOrderFolder(order.orderNumber);
            order.items.push(await this.resolveOrderItem({
                ...itemData,
                dispatchedQuantity: 0
            }, orderFolder, order.orderNumber));

            // Recalculate totalAmount
            order.totalAmount = order.items.reduce((sum, it) => sum + (it.price * it.quantity), 0);
            order.updatedAt = new Date();

            await this.saveWithAutoStatus(order);
            return order;
        } catch (error) {
            throw new Error(`Error adding item to order: ${error.message}`);
        }
    }

    // Get all orders
    async getAllOrders() {
        try {
            return await Order.find({})
                .populate('customerId', 'companyName CompanyNickname name phone address')
                .populate('items.itemId', 'name')
                .sort({ createdAt: -1 });
        } catch (error) {
            throw new Error(`Error fetching orders: ${error.message}`);
        }
    }

    // Get order by ID
    async getOrderById(id) {
        try {
            return await Order.findById(id)
                .populate('customerId', 'companyName CompanyNickname name phone address')
                .populate('items.itemId', 'name');
        } catch (error) {
            throw new Error(`Error finding order: ${error.message}`);
        }
    }

    // Get order by order number
    async getOrderByNumber(orderNumber) {
        try {
            // 1. Try exact match first (with provided number, which might be stripped or have spaces)
            let order = await Order.findOne({ orderNumber })
                .populate('customerId', 'companyName CompanyNickname name phone address')
                .populate('items.itemId', 'name');
            
            if (!order) {
                // 2. If not found, try stripping spaces from the search term
                const strippedNumber = orderNumber.replace(/\s+/g, '');
                order = await Order.findOne({ orderNumber: strippedNumber })
                    .populate('customerId', 'companyName CompanyNickname name phone address')
                    .populate('items.itemId', 'name');
            }

            if (!order) {
                // 3. If still not found, try a regex match that ignores spaces in the database
                // This handles cases where the database record has spaces but the search term doesn't
                const strippedSearch = orderNumber.replace(/\s+/g, '');
                const regexPattern = strippedSearch.split('').map(char => 
                    char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                ).join('\\s*');
                
                order = await Order.findOne({ 
                    orderNumber: { $regex: new RegExp(`^\\s*${regexPattern}\\s*$`, 'i') } 
                })
                .populate('customerId', 'companyName CompanyNickname name phone address')
                .populate('items.itemId', 'name');
            }
            
            return order;
        } catch (error) {
            throw new Error(`Error finding order by number: ${error.message}`);
        }
    }

    // Get orders by status
    async getOrdersByStatus(status) {
        try {
            if (!Object.values(OrderStatus).includes(status)) {
                throw new Error('Invalid order status');
            }
            return await Order.find({ status })
                .populate('customerId', 'companyName CompanyNickname name phone address')
                .populate('items.itemId', 'name')
                .sort({ createdAt: -1 });
        } catch (error) {
            throw new Error(`Error fetching orders by status: ${error.message}`);
        }
    }

    // Get orders by payment status
    async getOrdersByPaymentStatus(paymentStatus) {
        try {
            if (!Object.values(PaymentStatus).includes(paymentStatus)) {
                throw new Error('Invalid payment status');
            }
            return await Order.find({ paymentStatus })
                .populate('customerId', 'companyName CompanyNickname name phone address')
                .populate('items.itemId', 'name')
                .sort({ createdAt: -1 });
        } catch (error) {
            throw new Error(`Error fetching orders by payment status: ${error.message}`);
        }
    }

    // Update order
    async updateOrder(id, updateData) {
        try {
            const orderFolder = updateData.orderNumber ? ensureOrderFolder(updateData.orderNumber) : null;
            const resolvedUpdateData = { ...updateData };
            if (Array.isArray(updateData.items)) {
                resolvedUpdateData.items = await this.resolveOrderItems(updateData.items, orderFolder, updateData.orderNumber);
                resolvedUpdateData.totalAmount = resolvedUpdateData.items.reduce((sum, it) => sum + (it.price * it.quantity), 0);
            }
            const order = await Order.findByIdAndUpdate(
                id,
                {
                    ...resolvedUpdateData,
                    ...(orderFolder ? { orderImage: resolvedUpdateData.orderImage || orderFolder } : {}),
                    updatedAt: new Date()
                },
                { new: true, runValidators: true }
            );
            if (order) {
                await this.syncOrderItemFolders(order);
                await this.saveWithAutoStatus(order);
            }
            return order;
        } catch (error) {
            throw new Error(`Error updating order: ${error.message}`);
        }
    }

    findOrderItem(order, itemId) {
        const item = order.items.id?.(itemId) || order.items.find(it => String(it._id) === itemId || String(it.itemId) === itemId);
        if (!item) {
            throw new Error('Order item not found');
        }
        return item;
    }

    async markCustomerAccepted(orderId, itemId, accepted = true) {
        const order = await Order.findById(orderId);
        if (!order) throw new Error('Order not found');
        const item = this.findOrderItem(order, itemId);
        item.customerAccepted = Boolean(accepted);
        item.customerAcceptedAt = accepted ? new Date() : undefined;
        return await this.saveWithAutoStatus(order);
    }

    async addCustomerFeedback(orderId, itemId, feedbackData) {
        const order = await Order.findById(orderId);
        if (!order) throw new Error('Order not found');
        const item = this.findOrderItem(order, itemId);
        item.customerFeedback.push({
            _id: uuidv4(),
            content: feedbackData.content,
            status: FeedbackStatus.PROCESSING,
            createdBy: feedbackData.createdBy || '',
            createdAt: new Date(),
            updatedAt: new Date()
        });
        return await this.saveWithAutoStatus(order);
    }

    async updateCustomerFeedback(orderId, itemId, feedbackId, feedbackData) {
        const order = await Order.findById(orderId);
        if (!order) throw new Error('Order not found');
        const item = this.findOrderItem(order, itemId);
        const feedback = item.customerFeedback.find(row => row._id === feedbackId);
        if (!feedback) throw new Error('Customer feedback not found');
        if (feedbackData.content !== undefined) feedback.content = feedbackData.content;
        if (feedbackData.status !== undefined) feedback.status = feedbackData.status;
        feedback.updatedAt = new Date();
        return await this.saveWithAutoStatus(order);
    }

    async setProductionProcess(orderId, itemId, steps, updatedBy = '') {
        const order = await Order.findById(orderId);
        if (!order) throw new Error('Order not found');
        const item = this.findOrderItem(order, itemId);
        item.productionProcess = this.normalizeProductionProcess(steps, updatedBy);
        return await this.saveWithAutoStatus(order);
    }

    async importTemplateProductionProcess(orderId, itemId, updatedBy = '') {
        return await this.setProductionProcess(orderId, itemId, this.getTemplateProductionProcess(updatedBy), updatedBy);
    }

    async updateProductionProcessStep(orderId, itemId, stepId, stepData, updatedBy = '') {
        const order = await Order.findById(orderId);
        if (!order) throw new Error('Order not found');
        const item = this.findOrderItem(order, itemId);
        const step = item.productionProcess.find(row => row._id === stepId);
        if (!step) throw new Error('Production process step not found');
        ['cuttingInfo', 'machiningInfo', 'surfaceInfo', 'secondaryMachiningInfo', 'wireThreadInsertInfo'].forEach(field => {
            if (stepData[field] !== undefined) {
                step[field] = { ...(step[field]?.toObject ? step[field].toObject() : step[field] || {}), ...stepData[field] };
            }
        });
        if (stepData.type) step.type = stepData.type;
        if (stepData.sequence) step.sequence = stepData.sequence;
        step.updatedBy = updatedBy;
        step.updatedAt = new Date();
        item.productionProcess = this.normalizeProductionProcess(item.productionProcess, updatedBy);
        return await this.saveWithAutoStatus(order);
    }

    async updateOrderImage(id, folderPath) {
        try {
            const order = await Order.findByIdAndUpdate(
                id,
                { orderImage: folderPath, updatedAt: new Date() },
                { new: true }
            );
            return order;
        }
        catch (error) {
            throw new Error(`Error updating order image: ${error.message}`);
        }
    }

    // Update order status
    async updateOrderStatus(id, status) {
        try {
            if (!Object.values(OrderStatus).includes(status)) {
                throw new Error('Invalid order status');
            }
            const order = await Order.findByIdAndUpdate(
                id,
                {
                    status,
                    updatedAt: new Date()
                },
                { new: true }
            );
            return order;
        } catch (error) {
            throw new Error(`Error updating order status: ${error.message}`);
        }
    }

    async updateItem(orderId, itemId, price, quantity, version) {
        const order = await Order.findById(orderId);
        if (!order) throw new Error('Order not found');

        const target = order.items.find(it => String(it.itemId) === String(itemId));
        if (!target) throw new Error('Item not found');

        if (price != null) {
            if (price < 0) throw new Error('Item price cannot be negative');
            target.price = price;
        }
        if (quantity != null) {
            if (quantity < 1) throw new Error('Item quantity must be at least 1');
            target.quantity = quantity;
        }
        if (version != null) {
            const resolved = await this.resolveOrderItem({
                itemId: target.itemId,
                itemName: target.itemName,
                designNumber: target.designNumber,
                version,
                quantity: target.quantity,
                dispatchedQuantity: target.dispatchedQuantity || 0,
                price: target.price
            }, ensureOrderFolder(order.orderNumber), order.orderNumber);
            target.itemId = resolved.itemId;
            target.itemName = resolved.itemName;
            target.designNumber = resolved.designNumber;
            target.version = resolved.version;
        }

        order.totalAmount = order.items.reduce((sum, it) => sum + (it.price * it.quantity), 0);
        order.updatedAt = new Date();
        await this.saveWithAutoStatus(order);
        return order;
    }
    // Update payment status
    async updatePaymentStatus(id, paymentStatus) {
        try {
            if (!Object.values(PaymentStatus).includes(paymentStatus)) {
                throw new Error('Invalid payment status');
            }
            const order = await Order.findByIdAndUpdate(
                id,
                {
                    paymentStatus,
                    updatedAt: new Date()
                },
                { new: true }
            );
            return order;
        } catch (error) {
            throw new Error(`Error updating payment status: ${error.message}`);
        }
    }

    // Delete order
    async deleteOrder(id) {
        try {
            const order = await Order.findByIdAndDelete(id);
            return order;
        } catch (error) {
            throw new Error(`Error deleting order: ${error.message}`);
        }
    }

    // Update dispatched quantity for multiple items in an order
    async updateDispatchedQuantities(orderId, itemsToUpdate) {
        try {
            const order = await Order.findById(orderId);
            if (!order) throw new Error('Order not found');

            for (const update of itemsToUpdate) {
                const item = order.items.find(it => it.itemId.toString() === update.itemId.toString());
                if (item) {
                    item.dispatchedQuantity = (item.dispatchedQuantity || 0) + update.quantity;
                }
            }

            order.markModified('items');
            order.updatedAt = new Date();
            await this.saveWithAutoStatus(order);
            return order;
        } catch (error) {
            throw new Error(`Error updating dispatched quantities: ${error.message}`);
        }
    }

    // Get orders with pagination
    async getOrdersPaginated(page = 1, limit = 10, filters = {}) {
        try {
            const skip = (page - 1) * limit;
            const query = Order.find(filters)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit);

            const records = await query.exec();
            const total = await Order.countDocuments(filters);

            return {
                records,
                pagination: {
                    currentPage: page,
                    totalPages: Math.ceil(total / limit),
                    totalRecords: total,
                    hasNextPage: page < Math.ceil(total / limit),
                    hasPrevPage: page > 1
                }
            };
        } catch (error) {
            throw new Error(`Error fetching paginated orders: ${error.message}`);
        }
    }
}

export default new OrderDAO();
