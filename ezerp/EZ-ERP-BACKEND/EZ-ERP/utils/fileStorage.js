import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mime from 'mime-types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 本地存储目录
export const UPLOAD_DIR = path.join(__dirname, '../../files');
export const ORDERS_DIR = path.join(UPLOAD_DIR, 'orders');
export const ITEMS_DIR = path.join(UPLOAD_DIR, 'items');
export const INVENTORY_DIR = path.join(UPLOAD_DIR, 'inventory_records');

// 确保上传目录存在
export const ensureDirectories = () => {
    try {
        if (!fs.existsSync(UPLOAD_DIR)) {
            fs.mkdirSync(UPLOAD_DIR, { recursive: true });
            console.log('Created upload directory:', UPLOAD_DIR);
        }
        if (!fs.existsSync(ORDERS_DIR)) {
            fs.mkdirSync(ORDERS_DIR, { recursive: true });
            console.log('Created orders directory:', ORDERS_DIR);
        }
        if (!fs.existsSync(ITEMS_DIR)) {
            fs.mkdirSync(ITEMS_DIR, { recursive: true });
            console.log('Created items directory:', ITEMS_DIR);
        }
        if (!fs.existsSync(INVENTORY_DIR)) {
            fs.mkdirSync(INVENTORY_DIR, { recursive: true });
            console.log('Created inventory directory:', INVENTORY_DIR);
        }
        console.log('File storage directories initialized:', { UPLOAD_DIR, ORDERS_DIR, ITEMS_DIR, INVENTORY_DIR });
    } catch (error) {
        console.error('Error creating directories:', error);
        throw error;
    }
};

/**
 * 确保某个 item 的图号文件夹存在
 * @param {string} designNumber 
 * @returns {string} 相对路径 (如 'items/DN123')
 */
export function ensureItemFolder(designNumber) {
    if (!designNumber) return null;
    
    const folderName = designNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
    const fullPath = path.join(ITEMS_DIR, folderName);
    const relativePath = path.join('items', folderName);

    if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
        console.log('Created item folder:', fullPath);
    }

    return relativePath;
}

/**
 * 确保某个订单的文件夹存在
 * @param {string} orderNumber
 * @returns {string} 相对路径 (如 'orders/ORD123')
 */
export function ensureOrderFolder(orderNumber) {
    if (!orderNumber) return null;

    const folderName = String(orderNumber).replace(/[^a-zA-Z0-9_-]/g, '_');
    const fullPath = path.join(ORDERS_DIR, folderName);
    const relativePath = path.join('orders', folderName);

    if (!fs.existsSync(fullPath)) {
        fs.mkdirSync(fullPath, { recursive: true });
        console.log('Created order folder:', fullPath);
    }

    return relativePath;
}

// 初始化目录
ensureDirectories();

/**
 * 保存上传的文件到本地
 * @param {Object} file - multer 文件对象
 * @param {string} type - 'order' 或 'item'
 * @param {string} subDir - 可选的子目录名（相对于 type 目录）
 * @returns {Object} { filename: string, path: string, url: string }
 */
export async function saveFile(file, type = 'item', subDir = null) {
    if (!file) {
        throw new Error('saveFile: file is required');
    }

    if (!file.buffer) {
        throw new Error('saveFile: file.buffer is required. Make sure multer is configured with memoryStorage.');
    }

    // 确保目录存在
    ensureDirectories();

    let targetDir;
    let typeDir;
    
    switch(type) {
        case 'order':
            targetDir = ORDERS_DIR;
            typeDir = 'orders';
            break;
        case 'inventory_records':
            targetDir = INVENTORY_DIR;
            typeDir = 'inventory_records';
            break;
        default:
            targetDir = ITEMS_DIR;
            typeDir = 'items';
    }
    
    if (subDir) {
        targetDir = path.join(targetDir, subDir);
        if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
        }
    }

    const timestamp = Date.now();
    const originalName = file.originalname || 'file';
    const ext = path.extname(originalName);
    const baseName = path.basename(originalName, ext);
    const sanitizedName = baseName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${timestamp}-${sanitizedName}${ext}`;
    const filePath = path.join(targetDir, filename);

    try {
        // 保存文件
        fs.writeFileSync(filePath, file.buffer);
        console.log('File saved successfully:', { filename, filePath, size: file.buffer.length });
        
        // 验证文件是否真的写入
        if (!fs.existsSync(filePath)) {
            throw new Error(`File was not saved to ${filePath}`);
        }
    } catch (error) {
        console.error('Error saving file:', error);
        throw new Error(`Failed to save file: ${error.message}`);
    }

    // 相对路径用于存储（相对于 files 目录）
    const relativePath = subDir ? path.join(typeDir, subDir, filename) : path.join(typeDir, filename);
    const dirRelativePath = subDir ? path.join(typeDir, subDir) : typeDir;

    return {
        filename,
        path: relativePath,
        dirPath: dirRelativePath,
        fullPath: filePath
    };
}

/**
 * 根据相对路径获取文件的完整路径
 * @param {string} relativePath - 相对路径（如 'orders/xxx.pdf'）
 * @returns {string} 完整文件路径
 */
export function getFilePath(relativePath) {
    if (!relativePath) {
        return null;
    }
    return path.join(UPLOAD_DIR, relativePath);
}

/**
 * 检查文件是否存在
 * @param {string} relativePath - 相对路径
 * @returns {boolean}
 */
export function fileExists(relativePath) {
    if (!relativePath) {
        return false;
    }
    const fullPath = getFilePath(relativePath);
    return fs.existsSync(fullPath);
}

/**
 * 删除文件
 * @param {string} relativePath - 相对路径
 */
export function deleteFile(relativePath) {
    if (!relativePath) {
        return;
    }
    const fullPath = getFilePath(relativePath);
    if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
        fs.unlinkSync(fullPath);
    }
}

/**
 * 获取文件的 MIME 类型
 * @param {string} relativePath - 相对路径
 * @returns {string}
 */
export function getFileMimeType(relativePath) {
    if (!relativePath) {
        return 'application/octet-stream';
    }
    return mime.lookup(relativePath) || 'application/octet-stream';
}

/**
 * 列出子目录中的所有文件
 * @param {string} relativePath - 相对路径
 * @returns {Array} 文件名列表
 */
export function listFiles(relativePath) {
    if (!relativePath) return [];
    
    const fullPath = getFilePath(relativePath);
    if (!fs.existsSync(fullPath)) return [];
    
    const stats = fs.statSync(fullPath);
    const dirPath = stats.isDirectory() ? fullPath : path.dirname(fullPath);
    
    try {
        const files = fs.readdirSync(dirPath);
        return files.map(file => {
            const fileStats = fs.statSync(path.join(dirPath, file));
            if (fileStats.isFile()) {
                // 返回相对于 UPLOAD_DIR 的路径
                const dirRelativePath = stats.isDirectory() ? relativePath : path.dirname(relativePath);
                return {
                    name: file,
                    path: path.join(dirRelativePath, file),
                    size: fileStats.size,
                    mtime: fileStats.mtime
                };
            }
            return null;
        }).filter(Boolean);
    } catch (error) {
        console.error('Error listing files:', error);
        return [];
    }
}

export default {
    saveFile,
    getFilePath,
    fileExists,
    deleteFile,
    getFileMimeType,
    listFiles,
    ensureItemFolder,
    ensureOrderFolder
};
