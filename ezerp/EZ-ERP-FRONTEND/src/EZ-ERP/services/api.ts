import axios from 'axios';

// Prefer same-origin '/api' to avoid hard-coding server IPs. Fallback to env or localhost for dev.
const API_URL = (typeof window !== 'undefined' ? '/api' : '') || import.meta.env.VITE_API_URL || 'http://localhost:3000/api';
console.log("API URL:", API_URL);

const api = axios.create({
    baseURL: API_URL,
    withCredentials: true, // Enable sending cookies
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
    }
});

// Add a request interceptor to include the auth token
api.interceptors.request.use(
    (config) => {
        if (import.meta.env.DEV) {
            console.debug("Making request to:", config.url, "with data:", config.data);
        }
        return config;
    },
    (error) => {
        console.error("Request error:", error);
        return Promise.reject(error);
    }
);

// Add a response interceptor to handle errors
api.interceptors.response.use(
    (response) => {
        if (import.meta.env.DEV) {
            console.debug("Response received:", response);
        }
        return response;
    },
    (error) => {
        console.error("Response error:", error.response?.data || error);
        if (error.response?.status === 401) {
            // Handle unauthorized access
            window.location.href = '/#/Login';
        }
        return Promise.reject(error);
    }
);

// Auth Service
export const authService = {
    login: (credentials: { username: string; password: string }) => {
        console.log("Login request with credentials:", credentials);
        return api.post('/auth/login', credentials, {
            validateStatus: function (status) {
                return status < 500; // Resolve only if the status code is less than 500
            }
        });
    },
    register: (userData: { username: string; password: string; firstName: string; lastName: string; role?: string }) =>
        api.post('/auth/register', userData),
    logout: () => api.post('/auth/logout'),
    changePassword: (data: { oldPassword: string; newPassword: string }) =>
        api.post('/auth/change-password', data),
    getCurrentUser: () => api.get('/auth/profile'),
    // User management methods
    getAllUsers: () => api.get('/users'),
    createUser: (userData: {
        username: string;
        password: string;
        firstName: string;
        lastName: string;
        role: string;
    }) => api.post('/users', userData),
    updateUser: (id: string, userData: {
        firstName?: string;
        lastName?: string;
        role?: string;
    }) => api.put(`/users/${id}`, userData),
    deleteUser: (id: string) => api.delete(`/users/${id}`),
};

// Order Service
export const orderService = {
    getAll: () => api.get('/orders'),
    getById: (id: string) => api.get(`/orders/${id}`),
    getByNumber: (orderNumber: string) => api.get(`/orders/number/${orderNumber}`),
    getByStatus: (status: string) => api.get(`/orders/status/${status}`),
    getProcessing: () => api.get('/orders/processing'),
    getByPaymentStatus: (paymentStatus: string) => api.get(`/orders/payment/${paymentStatus}`),
    create: (orderData: {
        orderNumber: string;
        customerId: string;
        description: string;
        items: Array<{
            itemId: string;
            itemName: string;
            designNumber: string;
            version?: string;
            quantity: number;
            price: number;
        }>;
        totalAmount: number;
        status: 'BIDDING' | 'PENDING' | 'PROCESSING' | 'CANCELLED' | 'COMPLETED' | 'SHIPPED';
        paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
        shippingAddress: string;
        receivedDate?: string;
        dueDate: string;
        notes?: string;
        isRework?: boolean;
        reworkReason?: string;
        reworkOrderNumber?: string;
        orderImage?: string;
    }) => api.post('/orders', orderData),
    update: (id: string, orderData: {
        orderNumber?: string;
        customerId?: string;
        description?: string;
        items?: Array<{
            itemId?: string;
            itemName?: string;
            designNumber?: string;
            version?: string;
            quantity?: number;
            price?: number;
        }>;
        totalAmount?: number;
        status?: 'BIDDING' | 'PENDING' | 'PROCESSING' | 'CANCELLED' | 'COMPLETED' | 'SHIPPED';
        paymentStatus?: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
        receivedDate?: string;
        dueDate?: string;
        shippingAddress?: string;
        notes?: string;
        isRework?: boolean;
        reworkReason?: string;
        reworkOrderNumber?: string;
        orderImage?: string;
    }) => api.put(`/orders/${id}`, orderData),
    updateStatus: (id: string, status: 'BIDDING' | 'PENDING' | 'PROCESSING' | 'CANCELLED' | 'COMPLETED' | 'SHIPPED') =>
        api.patch(`/orders/${id}/status`, { status }),
    updatePaymentStatus: (id: string, paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED') =>
        api.patch(`/orders/${id}/payment`, { paymentStatus }),
    uploadImage: (id: string, file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        return api.post(`/orders/${id}/upload-image`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
    },
    getImageUrl: (id: string) => api.get(`/orders/image/${id}`),
    getFiles: (id: string) => api.get<{ name: string; path: string; size: number; mtime: string }[]>(`/orders/${id}/files`),
    markCustomerAccepted: (id: string, itemId: string, accepted = true) =>
        api.patch(`/orders/${id}/items/${itemId}/customer-accepted`, { accepted }),
    addCustomerFeedback: (id: string, itemId: string, data: { content: string; createdBy?: string }) =>
        api.post(`/orders/${id}/items/${itemId}/customer-feedback`, data),
    updateCustomerFeedback: (id: string, itemId: string, feedbackId: string, data: { content?: string; status?: '处理中' | '已处理' }) =>
        api.patch(`/orders/${id}/items/${itemId}/customer-feedback/${feedbackId}`, data),
    setProductionProcess: (id: string, itemId: string, steps: any[], updatedBy?: string) =>
        api.put(`/orders/${id}/items/${itemId}/production-process`, { steps, updatedBy }),
    importProductionTemplate: (id: string, itemId: string, updatedBy?: string) =>
        api.post(`/orders/${id}/items/${itemId}/production-process/template`, { updatedBy }),
    updateProductionProcessStep: (id: string, itemId: string, stepId: string, data: any) =>
        api.patch(`/orders/${id}/items/${itemId}/production-process/${stepId}`, data),
    batchImport: (file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        return api.post('/orders/batch-import', formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
    },
    delete: (id: string) => api.delete(`/orders/${id}`),
};

// Supplier Service
export const supplierService = {
    getAll: () => api.get('/suppliers'),
    getById: (id: string) => api.get(`/suppliers/${id}`),
    search: (query: string) => api.get(`/suppliers/search/${query}`),
    create: (supplierData: {
        companyName: string;
        CompanyNickname: string;
        name: string;
        department?: string;
        position?: string;
        phone?: string;
        address?: string;
        notes?: string;
    }) => api.post('/suppliers', supplierData),
    update: (id: string, supplierData: {
        companyName?: string;
        CompanyNickname?: string;
        name?: string;
        department?: string;
        position?: string;
        phone?: string;
        address?: string;
        notes?: string;
    }) => api.put(`/suppliers/${id}`, supplierData),
    delete: (id: string) => api.delete(`/suppliers/${id}`),
};

// Customer Service
export const customerService = {
    getAll: () => api.get('/customers'),
    getById: (id: string) => api.get(`/customers/${id}`),
    search: (query: string) => api.get(`/customers/search/${query}`),
    create: (customerData: {
        companyName: string;
        CompanyNickname: string;
        name: string;
        department: string;
        position: string;
        phone?: string;
        address: string;
    }) => api.post('/customers', customerData),
    update: (id: string, customerData: {
        companyName?: string;
        CompanyNickname?: string;
        name?: string;
        department?: string;
        position?: string;
        phone?: string;
        address?: string;
    }) => api.put(`/customers/${id}`, customerData),
    delete: (id: string) => api.delete(`/customers/${id}`),
};

// Message Service
export const messageService = {
    getAll: () => api.get('/messages'),
    getById: (id: string) => api.get(`/messages/${id}`),
    getByOrderNumber: (orderNumber: string) => api.get(`/messages/order/${orderNumber}`),
    getByType: (messageType: string) => api.get(`/messages/type/${messageType}`),
    getUnread: () => api.get('/messages/unread'),
    create: (messageData: {
        messageType: 'new order' | 'order status change' | 'order update' | 'others' | 'task related' | 'inventory record' | 'qc check' | 'order dispatch';
        messageTitle: string;
        messageContent: string;
        postedBy: string;
        orderRelated?: boolean;
        orderNumber?: string;
        readBy?: string[];
    }) => api.post('/messages', messageData),
    update: (id: string, messageData: {
        messageType?: 'new order' | 'order status change' | 'order update' | 'others' | 'task related' | 'inventory record' | 'qc check' | 'order dispatch';
        messageTitle?: string;
        messageContent?: string;
        postedBy?: string;
        orderRelated?: boolean;
        orderNumber?: string;
        readBy?: string[];
    }) => api.put(`/messages/${id}`, messageData),
    markAsRead: (id: string, username?: string) => api.put(`/messages/${id}/read`, { username }),
    delete: (id: string) => api.delete(`/messages/${id}`),
};

// Task Service
export const taskService = {
    getAll: () => api.get('/tasks'),
    getById: (id: string) => api.get(`/tasks/${id}`),
    getByStatus: (status: string) => api.get(`/tasks/status/${status}`),
    getByPriority: (priority: string) => api.get(`/tasks/priority/${priority}`),
    getByAssignee: (assignedTo: string) => api.get(`/tasks/assignee/${assignedTo}`),
    getByOrderNumber: (orderNumber: string) => api.get(`/tasks/order/${orderNumber}`),
    create: (taskData: {
        title: string;
        description: string;
        assignedTo: string;
        assignedBy: string;
        dueDate: string;
        status?: 'pending' | 'in progress' | 'completed';
        priority?: 'low' | 'medium' | 'high';
        orderRelated?: boolean;
        orderNumber?: string;
    }) => api.post('/tasks', taskData),
    update: (id: string, taskData: {
        title?: string;
        description?: string;
        assignedTo?: string;
        assignedBy?: string;
        dueDate?: string;
        status?: 'pending' | 'in progress' | 'completed';
        priority?: 'low' | 'medium' | 'high';
        orderRelated?: boolean;
        orderNumber?: string;
    }) => api.put(`/tasks/${id}`, taskData),
    markAsCompleted: (id: string) => api.patch(`/tasks/${id}/complete`),
    delete: (id: string) => api.delete(`/tasks/${id}`),
};

// Item Service
export const itemService = {
    getAll: () => api.get('/items'),
    getLookup: () => api.get('/items/lookup'),
    getById: (id: string) => api.get(`/items/${id}`),
    getByOrderNumber: (orderNumber: string) => api.get(`/items/order/${orderNumber}`),
    create: (itemData: {
        name: string;
        type: string;
        quantity: number;
        designNumber?: string;
        version?: string;
        price?: number;
        size?: string;
        material?: string;
        standard?: string;
        weight?: number;
        description?: string;
        orderNumber?: string;
        createMachiningSemiProduct?: boolean;
    }) => api.post('/items', itemData),
    update: (id: string, itemData: {
        name?: string;
        type?: string;
        quantity?: number;
        designNumber?: string;
        version?: string;
        price?: number;
        size?: string;
        material?: string;
        standard?: string;
        weight?: number;
        description?: string;
        orderNumber?: string;
    }) => api.put(`/items/${id}`, itemData),
    updateQuantity: (id: string, quantity: number) => api.patch(`/items/${id}/quantity`, { quantity }),
    getFiles: (id: string) => api.get<{ name: string; path: string }[]>(`/items/${id}/files`),
    uploadImage: (id: string, file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        return api.post(`/items/${id}/upload-image`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
    },
    getImageUrl: (id: string) => api.get(`/items/image/${id}`),
    delete: (id: string) => api.delete(`/items/${id}`),
};

// Inventory Record Service
export const inventoryRecordService = {
    getAll: () => api.get('/inventory-records'),
    getPaginated: (page = 1, limit = 30, filters: { itemId?: string; type?: 'in' | 'out'; byUser?: string } = {}) =>
        api.get('/inventory-records/paginated', { params: { page, limit, ...filters } }),
    getById: (id: string) => api.get(`/inventory-records/${id}`),
    getByItemId: (itemId: string) => api.get(`/inventory-records/item/${itemId}`),
    getByType: (type: 'in' | 'out') => api.get(`/inventory-records/type/${type}`),
    getByUser: (userId: string) => api.get(`/inventory-records/user/${userId}`),
    getByDateRange: (startDate: string, endDate: string) => api.get(`/inventory-records/date-range/${startDate}/${endDate}`),
    create: (recordData: {
        items: Array<{
            itemId: string;
            quantity: number;
        }>;
        type: 'in' | 'out';
        byUser: string;
        description?: string;
        orderId?: string;
        producer?: string;
        producerType?: 'employee' | 'supplier' | '';
    }) => api.post('/inventory-records', recordData),
    update: (id: string, recordData: {
        items?: Array<{ itemId: string; quantity: number }>;
        type?: 'in' | 'out';
        description?: string;
        orderId?: string;
        signed?: boolean;
        signedBy?: string;
        producer?: string;
        producerType?: 'employee' | 'supplier' | '';
    }) => api.put(`/inventory-records/${id}`, recordData),
    sign: (id: string, signedBy: string) => api.patch(`/inventory-records/${id}/sign`, { signedBy }),
    financeConfirm: (id: string) => api.patch(`/inventory-records/${id}/finance-confirm`),
    submitFinanceOpinion: (id: string, financeOpinion: string) =>
        api.patch(`/inventory-records/${id}/finance-opinion`, { financeOpinion }),
    sizeQCCheck: (id: string, qcData: {
        qcUser: string;
        items: Array<{ itemId: string; quantity: number }>;
        rejectedItems?: Array<{ itemName: string; designNumber: string; rejectedQuantity: number; reason: string }>;
        description?: string;
        filePath?: string;
    }) => api.patch(`/inventory-records/${id}/qc-check`, qcData),
    appearanceQCCheck: (id: string, qcData: {
        qcUser: string;
        items: Array<{ itemId: string; quantity: number }>;
        rejectedItems?: Array<{ itemName: string; designNumber: string; rejectedQuantity: number; reason: string }>;
        description?: string;
    }) => api.patch(`/inventory-records/${id}/appearance-qc-check`, qcData),
    uploadQCReport: (id: string, file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        return api.post(`/inventory-records/${id}/upload-qc-report`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
        });
    },
    getOverviewProduction: () => api.get('/inventory-records/overview/production'),
    getProductionProgress: (orderNumber: string) => api.get(`/inventory-records/production/${orderNumber}`),
    delete: (id: string) => api.delete(`/inventory-records/${id}`),
};

export default api;
