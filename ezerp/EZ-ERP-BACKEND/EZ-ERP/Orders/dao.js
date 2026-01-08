import Order from './model.js';
import { OrderStatus, PaymentStatus } from './schema.js';
import { deleteFile } from '../utils/fileStorage.js';
import { v4 as uuidv4 } from 'uuid';

class OrderDAO {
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
            const order = new Order({
                ...orderData,
                items: orderData.items.map(item => ({
                    itemId: item.itemId,
                    itemName: item.itemName,
                    designNumber: item.designNumber,
                    quantity: item.quantity,
                    dispatchedQuantity: item.dispatchedQuantity || 0,
                    price: item.price
                })),
                _id: orderData._id || `ORD-${uuidv4().substring(0, 8)}`,
                status: orderData.status || OrderStatus.PENDING,
                paymentStatus: orderData.paymentStatus || PaymentStatus.PENDING,
                createdAt: new Date(),
                updatedAt: new Date()
            });
            return await order.save();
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

            order.items.push({
                itemId: itemData.itemId, // Ensure itemId is saved
                itemName: itemData.itemName, // Ensure itemName is saved
                designNumber: itemData.designNumber,
                quantity: itemData.quantity,
                dispatchedQuantity: 0,
                price: itemData.price
            });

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
            const order = await Order.findByIdAndUpdate(
                id,
                {
                    ...updateData,
                    updatedAt: new Date()
                },
                { new: true, runValidators: true }
            );
            return order;
        } catch (error) {
            throw new Error(`Error updating order: ${error.message}`);
        }
    }

    async updateOrderImage(id, imagePath) {
        try {
            // Get the current order to delete old image
            const currentOrder = await Order.findById(id);
            if (currentOrder && currentOrder.orderImage) {
                deleteFile(currentOrder.orderImage);
            }
            const order = await Order.findByIdAndUpdate(
                id,
                { orderImage: imagePath, updatedAt: new Date() },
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

    async updateItem(orderId, itemId, price, quantity) {
        const order = await Order.findById(orderId);
        if (!order) throw new Error('Order not found');

        const target = order.items.find(it => it.itemId === itemId);
        if (!target) throw new Error('Item not found');

        if (price != null) {
            if (price < 0) throw new Error('Item price cannot be negative');
            target.price = price;
        }
        if (quantity != null) {
            if (quantity < 1) throw new Error('Item quantity must be at least 1');
            target.quantity = quantity;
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
