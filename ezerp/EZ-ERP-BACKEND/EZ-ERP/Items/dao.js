import Item from './model.js';
import { deleteFile, ensureItemFolder } from '../utils/fileStorage.js';
import { v4 as uuidv4 } from 'uuid';
import mongoose from 'mongoose';

class ItemDAO {
    async createItem(itemData) {
        try {
            const folderPath = ensureItemFolder(itemData.designNumber);
            const item = new Item({ 
                _id: itemData._id || uuidv4(), 
                ...itemData,
                folderPath: folderPath || itemData.folderPath
            });
            return await item.save();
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
            const designNumbers = [...new Set(order.items.map(it => it.designNumber).filter(dn => dn))];
            // Also keep original item IDs for items without design numbers
            const itemIds = order.items.map(it => it.itemId);
            
            // Return items that match either the specific IDs or the design numbers
            return await Item.find({ 
                $or: [
                    { _id: { $in: itemIds } },
                    { designNumber: { $in: designNumbers } }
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
