import Log from './model.js';
import { v4 as uuidv4 } from 'uuid';

class LogDAO {
    async createLog(logData) {
        try {
            const log = new Log({
                ...logData,
                _id: `LOG-${uuidv4().substring(0, 8)}`,
                timestamp: new Date()
            });
            return await log.save();
        } catch (error) {
            console.error('Error creating log:', error.message);
            // We don't throw here to avoid breaking the main request flow
        }
    }

    async getAllLogs(page = 1, limit = 50) {
        try {
            const skip = (page - 1) * limit;
            const logs = await Log.find({})
                .sort({ timestamp: -1 })
                .skip(skip)
                .limit(limit);
            const total = await Log.countDocuments();
            return {
                logs,
                total,
                pages: Math.ceil(total / limit),
                currentPage: page
            };
        } catch (error) {
            throw new Error(`Error fetching logs: ${error.message}`);
        }
    }

    async getLogsByModule(module, page = 1, limit = 50) {
        try {
            const skip = (page - 1) * limit;
            return await Log.find({ module })
                .sort({ timestamp: -1 })
                .skip(skip)
                .limit(limit);
        } catch (error) {
            throw new Error(`Error fetching logs by module: ${error.message}`);
        }
    }
}

export default new LogDAO();

