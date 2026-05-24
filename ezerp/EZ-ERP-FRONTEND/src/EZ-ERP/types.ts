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
    standard?: string;
    description?: string;
    folderPath?: string;
    createdAt?: string;
}
