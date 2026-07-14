import express from 'express';
import supplierDAO from './dao.js';

const router = express.Router();

const validateSupplierData = (req, res, next) => {
    const { companyName, CompanyNickname, name, phone } = req.body;
    if (!companyName || !CompanyNickname || !name) {
        return res.status(400).json({ error: 'Company name, nickname, and contact name are required' });
    }
    if (phone) {
        const phoneRegex = /^\+?[\d\s-()]+$/;
        if (!phoneRegex.test(phone)) {
            return res.status(400).json({ error: 'Invalid phone number format' });
        }
    }
    next();
};

router.post('/', validateSupplierData, async (req, res) => {
    try {
        const supplier = await supplierDAO.createSupplier(req.body);
        res.status(201).json(supplier);
    } catch (error) {
        res.status(error.message.includes('duplicate key') ? 409 : 400).json({ error: error.message });
    }
});

router.get('/', async (req, res) => {
    try {
        res.json(await supplierDAO.getAllSuppliers());
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/search/:query', async (req, res) => {
    try {
        res.json(await supplierDAO.searchSuppliers(req.params.query));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/:id', async (req, res) => {
    try {
        const supplier = await supplierDAO.getSupplierById(req.params.id);
        if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
        res.json(supplier);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.put('/:id', validateSupplierData, async (req, res) => {
    try {
        const supplier = await supplierDAO.updateSupplier(req.params.id, req.body);
        if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
        res.json(supplier);
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        const supplier = await supplierDAO.deleteSupplier(req.params.id);
        if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
        res.json({ message: 'Supplier deleted successfully' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
