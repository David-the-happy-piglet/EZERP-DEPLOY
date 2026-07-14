import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import itemDAO from './dao.js';
import { saveFile, getFilePath, fileExists, listFiles } from '../utils/fileStorage.js';

const router = express.Router();

// Configure multer for file uploads (in memory)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 50 * 1024 * 1024 // 50MB limit
    }
});

// Middleware to validate item data
const validateItemData = (req, res, next) => {
    const { name, type, orderId, quantity, size, standard, description } = req.body;
    if (orderId) {
        if (!mongoose.Types.ObjectId.isValid(orderId)) {
            return res.status(400).json({ error: 'Invalid order id' });
        }
    }
    if (!name || !type || !quantity || !size || !standard || !description) {
        return res.status(400).json({ error: 'Name, type, quantity, size, standard, and description are required' });
    }
    next();
};

router.get('/', async (req, res) => {
    try {
        const items = await itemDAO.getAllItems();
        res.status(200).json(items);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching items', error: error.message });
    }
});

router.get('/lookup', async (req, res) => {
    try {
        const items = await itemDAO.getItemLookup();
        res.status(200).json(items);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching item lookup', error: error.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const item = await itemDAO.getItemById(req.params.id);
        res.status(200).json(item);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching item', error: error.message });
    }
});

router.get('/image/:id', async (req, res) => {
    try {
        const item = await itemDAO.getItemById(req.params.id);
        if (!item || !item.folderPath) {
            return res.status(404).json({ message: 'Item folder not found' });
        }
        // Since folderPath is now a directory, we might need a different way to handle "image"
        // But for now let's just update the field name to avoid errors
        if (!fileExists(item.folderPath)) {
            return res.status(404).json({ message: 'Folder not found' });
        }
        // Return the URL path for the client to access
        res.status(200).json({ url: `/files/${item.folderPath}` });
    } catch (error) {
        res.status(500).json({ message: 'Error fetching item folder', error: error.message });
    }
});
router.get('/:id/files', async (req, res) => {
    try {
        const item = await itemDAO.getItemById(req.params.id);
        if (!item || !item.folderPath) {
            return res.status(200).json([]);
        }
        const files = listFiles(item.folderPath);
        res.status(200).json(files);
    } catch (error) {
        res.status(500).json({ message: 'Error listing files', error: error.message });
    }
});

router.get('/order/:orderNumber', async (req, res) => {
    try {
        const items = await itemDAO.getItemsByOrderNumber(req.params.orderNumber);
        res.status(200).json(items);
    } catch (error) {
        res.status(500).json({ message: 'Error fetching items', error: error.message });
    }
});

router.post('/', async (req, res) => {
    try {
        const item = await itemDAO.createItem(req.body);
        res.status(201).json(item);
    } catch (error) {
        res.status(500).json({ message: 'Error creating item', error: error.message });
    }
});

router.post('/:id/upload-image', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }
        
        const item = await itemDAO.getItemById(req.params.id);
        if (!item) {
            return res.status(404).json({ message: 'Item not found' });
        }

        const subDir = item.designNumber ? item.designNumber.replace(/[^a-zA-Z0-9_-]/g, '_') : null;
        const savedFile = await saveFile(req.file, 'item', subDir);
        
        // Update the item with the new file path in the folderPath field.
        const updatedItem = await itemDAO.updateItemImage(req.params.id, savedFile.path);
        res.status(200).json(updatedItem);
    } catch (error) {
        res.status(500).json({ message: 'Error uploading image', error: error.message });
    }
});

router.put('/:id', async (req, res) => {
    try {
        const item = await itemDAO.updateItem(req.params.id, req.body);
        if (!item) {
            return res.status(404).json({ message: 'Item not found' });
        }
        res.status(200).json(item);
    } catch (error) {
        res.status(500).json({ message: 'Error updating item', error: error.message });
    }
});

router.patch('/:id/quantity', async (req, res) => {
    try {
        const { quantity } = req.body;
        const item = await itemDAO.updateItemQuantity(req.params.id, quantity);
        res.status(200).json(item);
    } catch (error) {
        res.status(500).json({ message: 'Error updating item quantity', error: error.message });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        const item = await itemDAO.deleteItem(req.params.id);
        res.status(200).json(item);
    } catch (error) {
        res.status(500).json({ message: 'Error deleting item', error: error.message });
    }
});
export default router;
