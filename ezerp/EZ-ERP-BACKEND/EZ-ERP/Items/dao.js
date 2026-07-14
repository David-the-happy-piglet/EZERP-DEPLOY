import Item from './model.js';
import { deleteFile, ensureItemFolder } from '../utils/fileStorage.js';
import { v4 as uuidv4 } from 'uuid';
import mongoose from 'mongoose';
import { normalizeProductVersion, productKey, versionQuery } from '../utils/productVersion.js';

class ItemDAO {
    shouldCreateMachiningSemiProduct(itemData) {
        const raw = itemData.createMachiningSemiProduct ?? itemData.hasMachiningSemiProduct;
        if (raw === undefined || raw === null || raw === '') return true;
        if (typeof raw === 'boolean') return raw;
        const normalized = String(raw).trim().toLowerCase();
        return !['false', '0', 'no', 'n', '否', '无', '没有', '不需要'].includes(normalized);
    }

    async createMachiningSemiProductIfNeeded(item, itemData) {
        if (!item || item.type !== 'PRODUCT' || !item.designNumber || !this.shouldCreateMachiningSemiProduct(itemData)) {
            return null;
        }

        const version = normalizeProductVersion(item.version || itemData.version);
        const existing = await Item.findOne({
            designNumber: item.designNumber,
            type: 'SEMI_PRODUCT',
            ...versionQuery(version)
        });
        if (existing) return existing;

        const semiProduct = new Item({
            _id: uuidv4(),
            name: item.name,
            designNumber: item.designNumber,
            version,
            type: 'SEMI_PRODUCT',
            quantity: 0,
            size: item.size,
            standard: item.standard,
            description: item.description || `由产品 [${item.designNumber}] 自动创建机加工半成品`,
            folderPath: item.folderPath,
            orderNumber: item.orderNumber || itemData.orderNumber || ''
        });

        return await semiProduct.save();
    }

    async createItem(itemData) {
        try {
            const folderPath = itemData.designNumber ? ensureItemFolder(itemData.designNumber) : undefined;
            const version = normalizeProductVersion(itemData.version);
            const item = new Item({ 
                _id: itemData._id || uuidv4(), 
                ...itemData,
                material: itemData.material || itemData.standard || '',
                version,
                orderNumber: itemData.orderNumber || '',
                folderPath: itemData.folderPath || folderPath
            });
            const savedItem = await item.save();
            await this.createMachiningSemiProductIfNeeded(savedItem, itemData);
            return savedItem;
        } catch (error) {
            throw new Error(`Error creating item: ${error.message}`);
        }
    }
    
    async getAllItems() {
        try {
            return await Item.find({}).sort({ createdAt: -1 });
        } catch (error) {
            throw new Error(`Error fetching items: ${error.message}`);
        }
    }

    async getItemLookup() {
        try {
            return await Item.find({})
                .select('_id name type quantity designNumber version')
                .sort({ designNumber: 1, version: 1 })
                .lean();
        } catch (error) {
            throw new Error(`Error fetching item lookup: ${error.message}`);
        }
    }

    async getItemById(id) {
        try {
            return await Item.findById(id);
        } catch (error) {
            throw new Error(`Error fetching item: ${error.message}`);
        }
    }
    async getItemsByOrderNumber(orderNumber) {
        try {
            const Order = mongoose.model('Order');
            const order = await Order.findOne({ orderNumber });
            if (!order) {
                return [];
            }
            // Get all unique design numbers from the order items
            const productKeys = [...new Set(order.items.map(it => productKey(it.designNumber, it.version)).filter(Boolean))];
            // Also keep original item IDs for items without design numbers
            const itemIds = order.items.map(it => it.itemId);
            const pairQueries = productKeys.map(key => {
                const [designNumber, version] = key.split('::');
                return { designNumber, ...versionQuery(version) };
            });

            // Return items that match either the specific IDs or the design numbers
            return await Item.find({ 
                $or: [
                    { _id: { $in: itemIds } },
                    ...pairQueries
                ]
            });
        } catch (error) {
            throw new Error(`Error fetching items by order number: ${error.message}`);
        }
    }
    async updateItem(id, itemData) {
        try {
            // If designNumber is being updated, ensure the new folder exists
            if (itemData.designNumber) {
                const folderPath = ensureItemFolder(itemData.designNumber);
                if (folderPath) {
                    itemData.folderPath = folderPath;
                }
            }
            if ('version' in itemData) {
                itemData.version = normalizeProductVersion(itemData.version);
            }
            return await Item.findByIdAndUpdate(id, itemData, { new: true });
        } catch (error) {
            throw new Error(`Error updating item: ${error.message}`);
        }
    }

    async updateItemImage(id, filePath) {
        try {
            const currentItem = await Item.findById(id);
            if (currentItem && currentItem.folderPath) {
                // If the current path is a file (contains a extension or is not just the folder)
                // we might want to delete it. But since we are now using folders, 
                // maybe we keep all uploads? The previous behavior was to delete.
                // To keep it simple and safe, let's just update the path.
                // If the user wants to manage the folder content, they can do it via OS.
            }
            return await Item.findByIdAndUpdate(id, { folderPath: filePath }, { new: true });
        } catch (error) {
            throw new Error(`Error updating item image: ${error.message}`);
        }
    }
    async updateItemQuantity(id, delta) {
        try {
            return await Item.findByIdAndUpdate(id, { $inc: { quantity: delta } }, { new: true });
        } catch (error) {
            throw new Error(`Error updating item quantity: ${error.message}`);
        }
    }
    async deleteItem(id) {
        try {
            const item = await Item.findById(id);
            if (!item) {
                throw new Error('Item not found');
            }
            if (item.quantity > 0) {
                throw new Error('Cannot delete item with quantity greater than 0. Please stock out first.');
            }
            return await Item.findByIdAndDelete(id);
        } catch (error) {
            throw new Error(`Error deleting item: ${error.message}`);
        }
    }

    // Get items with pagination
    async getItemsPaginated(page = 1, limit = 10, filters = {}) {
        try {
            const skip = (page - 1) * limit;
            const query = Item.find(filters)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit);

            const records = await query.exec();
            const total = await Item.countDocuments(filters);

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
            throw new Error(`Error fetching paginated items: ${error.message}`);
        }
    }
}

export default new ItemDAO();
