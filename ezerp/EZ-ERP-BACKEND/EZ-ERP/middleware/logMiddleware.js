import logDAO from '../Logs/dao.js';

const logMiddleware = (req, res, next) => {
    // Only log mutations and login/logout by default to keep DB size manageable
    // But since the user asked for "any CRUD", we'll include GET as well if needed.
    // Usually, READ is excluded unless it's a security requirement.
    // Let's log CREATE, UPDATE, DELETE, and special actions.
    
    const originalEnd = res.end;
    const startTime = Date.now();

    // Mapping HTTP methods to actions
    const methodToAction = {
        'POST': 'CREATE',
        'PUT': 'UPDATE',
        'PATCH': 'UPDATE',
        'DELETE': 'DELETE',
        'GET': 'READ'
    };

    // Extract module from path (e.g., /api/orders -> Orders)
    const pathParts = req.path.split('/').filter(Boolean);
    let moduleName = 'Unknown';
    if (pathParts.length > 0) {
        // If it starts with 'api', the module is the next part
        if (pathParts[0] === 'api' && pathParts.length > 1) {
            moduleName = pathParts[1].charAt(0).toUpperCase() + pathParts[1].slice(1);
        } else {
            moduleName = pathParts[0].charAt(0).toUpperCase() + pathParts[0].slice(1);
        }
    }

    // Special cases for Auth
    if (req.path.includes('/auth/login')) {
        moduleName = 'Auth';
    } else if (req.path.includes('/auth/logout')) {
        moduleName = 'Auth';
    }

    res.on('finish', async () => {
        // We only want to log if it's not a log-viewing request itself to avoid infinite loops
        if (req.path.includes('/api/logs')) return;

        // Skip logging if it's just a file read (unless specified)
        if (req.path.startsWith('/files/')) return;

        // Determine action
        let action = methodToAction[req.method] || 'OTHER';
        if (req.path.includes('/auth/login')) action = 'LOGIN';
        if (req.path.includes('/auth/logout')) action = 'LOGOUT';
        if (req.path.includes('/upload-image')) action = 'UPLOAD';

        // Prepare content
        // We exclude passwords from logs for security
        let content = {};
        if (req.method !== 'GET') {
            content = { ...req.body };
            if (content.password) content.password = '******';
        } else {
            content = { query: req.query, params: req.params };
        }

        const logData = {
            user: req.session?.user?.username || 'Guest',
            module: moduleName,
            action: action,
            method: req.method,
            path: req.path,
            content: content,
            ip: req.ip || req.connection.remoteAddress,
            statusCode: res.statusCode,
        };

        // Only log successful operations or errors (everything for now as requested)
        await logDAO.createLog(logData);
    });

    next();
};

export default logMiddleware;

