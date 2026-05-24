import Order from './model.js';
import Item from '../Items/model.js';
import { OrderStatus, PaymentStatus } from './schema.js';
import { ensureOrderFolder } from '../utils/fileStorage.js';
import { v4 as uuidv4 } from 'uuid';
import { normalizeProductVersion, versionQuery } from '../utils/productVersion.js';

class OrderDAO {
    async syncOrderItemFolders(order) {
        const folderPath = ensureOrderFolder(order.orderNumber);
        if (!folderPath || !Array.isArray(order.items)) return folderPath;

        const itemIds = order.items
            .map(item => item.itemId?.toString?.() || item.itemId)
            .filter(Boolean);
        const designNumbers = order.items
            .map(item => item.designNumber)
            .filter(Boolean);

        if (itemIds.length > 0 || designNumbers.length > 0) {
            await Item.updateMany(
                {
                    $or: [
                        ...(itemIds.length > 0 ? [{ _id: { $in: itemIds } }] : []),
                        ...(designNumbers.length > 0 ? [{ designNumber: { $in: designNumbers } }] : [])
                    ]
                },
                { $set: { folderPath } }
            );
        }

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
            folderPath: orderFolder || product.folderPath
        });
        return await semiProduct.save();
    }

    async resolveOrderItem(item, orderFolder) {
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
                    folderPath: orderFolder || baseItem.folderPath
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
            price: item.price
        };
    }

    async resolveOrderItems(items, orderFolder) {
        const resolved = [];
        for (const item of items) {
            resolved.push(await this.resolveOrderItem(item, orderFolder));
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
            const resolvedItems = await this.resolveOrderItems(orderData.items, orderFolder);
            const order = new Order({
                ...orderData,
                items: resolvedItems,
                orderImage: orderData.orderImage || orderFolder,
                _id: orderData._id || `ORD-${uuidv4().substring(0, 8)}`,
                status: orderData.status || OrderStatus.PENDING,
                paymentStatus: orderData.paymentStatus || PaymentStatus.PENDING,
                createdAt: new Date(),
                updatedAt: new Date()
            });
            const savedOrder = await order.save();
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
            }, orderFolder));

            // Recalculate totalAmount
            order.totalAmount = order.items.reduce((sum, it) => sum + (it.price * it.quantity), 0);
            order.updatedAt = new Date();

            await order.save();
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
                resolvedUpdateData.items = await this.resolveOrderItems(updateData.items, orderFolder);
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
            }
            return order;
        } catch (error) {
            throw new Error(`Error updating order: ${error.message}`);
        }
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
            }, ensureOrderFolder(order.orderNumber));
            target.itemId = resolved.itemId;
            target.itemName = resolved.itemName;
            target.designNumber = resolved.designNumber;
            target.version = resolved.version;
        }

        order.totalAmount = order.items.reduce((sum, it) => sum + (it.price * it.quantity), 0);
        order.updatedAt = new Date();
        await order.save();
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
            await order.save();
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
