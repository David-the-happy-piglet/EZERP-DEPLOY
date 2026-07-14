export interface Address {
    street?: string;
    city?: string;
    state?: string;
    country?: string;
    zipCode?: string;
}

export interface Customer {
    _id: string;
    companyName: string;
    CompanyNickname: string;
    name: string;
    department: string;
    position: string;
    phone?: string;
    address: string;
    createdAt?: string;
    updatedAt?: string;
}

export interface Supplier {
    _id: string;
    companyName: string;
    CompanyNickname: string;
    name: string;
    department?: string;
    position?: string;
    phone?: string;
    address?: string;
    notes?: string;
    createdAt?: string;
    updatedAt?: string;
}

export type ProcessStepType = 'CUTTING' | 'MACHINING' | 'SURFACE' | 'SECONDARY_MACHINING' | 'WIRE_THREAD_INSERT';

export interface CustomerFeedback {
    _id: string;
    content: string;
    status: '处理中' | '已处理';
    createdBy?: string;
    createdAt?: string;
    updatedAt?: string;
}

export interface ProductionProcessStep {
    _id: string;
    type: ProcessStepType;
    sequence: number;
    cuttingInfo?: Record<string, any>;
    machiningInfo?: Record<string, any>;
    surfaceInfo?: Record<string, any>;
    secondaryMachiningInfo?: Record<string, any>;
    wireThreadInsertInfo?: Record<string, any>;
    updatedBy?: string;
    updatedAt?: string;
}

export interface Order {
    _id: string;
    orderNumber: string;
    description: string;
    customer: Customer;
    items: Array<{
        itemId: string | { _id: string; name: string; designNumber?: string; version?: string };
        itemName: string;
        designNumber: string;
        version?: string;
        quantity: number;
        dispatchedQuantity?: number;
        price: number;
        customerAccepted?: boolean;
        customerAcceptedAt?: string;
        customerFeedback?: CustomerFeedback[];
        productionProcess?: ProductionProcessStep[];
    }>;
    totalAmount: number;
    status: 'BIDDING' | 'PENDING' | 'PROCESSING' | 'CANCELLED' | 'COMPLETED' | 'SHIPPED';
    paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
    shippingAddress: string;
    receivedDate?: string;
    dueDate: string;
    notes?: string;
    isRework: boolean;
    reworkReason?: string;
    reworkOrderNumber?: string;
    orderImage?: string;
    createdAt: string;
    updatedAt: string;
}

export interface Item {
    _id: string;
    name: string;
    type: 'PRODUCT' | 'MATERIAL' | 'SEMI_PRODUCT' | 'CUTTING_SEMI_PRODUCT' | 'DEFECTIVE_PRODUCT' | 'RESERVED_PRODUCT' | 'OTHER';
    quantity: number;
    designNumber?: string;
    version?: string;
    size?: string;
    material?: string;
    standard?: string;
    weight?: number;
    description?: string;
    folderPath?: string;
    orderNumber?: string;
    createdAt?: string;
}
