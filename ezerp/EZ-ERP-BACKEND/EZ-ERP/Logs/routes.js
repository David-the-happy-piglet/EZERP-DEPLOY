import express from 'express';
import logDAO from './dao.js';
import { verifySession, checkRole } from '../middleware/auth.js';

const router = express.Router();

// Get all logs (Admin only)
router.get('/', verifySession, checkRole(['ADMIN']), async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 50;
        const result = await logDAO.getAllLogs(page, limit);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get logs by module (Admin only)
router.get('/module/:module', verifySession, checkRole(['ADMIN']), async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 50;
        const logs = await logDAO.getLogsByModule(req.params.module, page, limit);
        res.json(logs);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

export default router;

