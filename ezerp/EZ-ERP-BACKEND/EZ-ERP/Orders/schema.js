import mongoose from 'mongoose';

// User roles enum


// Order status enum
export const OrderStatus = {
    BIDDING: 'BIDDING',
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    SHIPPED: 'SHIPPED',
    CANCELLED: 'CANCELLED',
    COMPLETED: 'COMPLETED'
};

// Payment status enum
export const PaymentStatus = {
    PENDING: 'PENDING',
    PAID: 'PAID',
    FAILED: 'FAILED',
    REFUNDED: 'REFUNDED'
};

const orderSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true,
        unique: true
    },
    orderNumber: {
        type: String,
        required: true,
        unique: true
    },

    customerId: {
        type: String,
        ref: 'Customer',
        required: true
    },
    description: {
        type: String,
        required: true,
    },
    items: [{
        itemId: {
            type: String,
            ref: 'Item',
            required: true
        },
        itemName: {
            type: String,
            required: true
        },

        designNumber: {
            type: String,
            required: true
        },
        version: {
            type: String,
            default: 'V1',
            trim: true
        },
        price: {      
        //unit price
            type: Number,
            min: 0
        },
        quantity: {
            type: Number,
            required: true,
            min: 1
        },
        dispatchedQuantity: {
            type: Number,
            default: 0,
            min: 0
        }
    }],
    totalAmount: {
        type: Number,
        min: 0
    },
    status: {
        type: String,
        enum: Object.values(OrderStatus),
        default: OrderStatus.PENDING
    },
    paymentStatus: {
        type: String,
        enum: Object.values(PaymentStatus),
        default: PaymentStatus.PENDING
    },
    shippingAddress: {
        type: String,
        required: true
    },
    receivedDate: {
        type: Date,
        get: (date) => date ? date.toISOString() : null,
        set: (date) => date ? new Date(date) : null
    },
    dueDate: {
        type: Date,
        required: true,
        get: (date) => date ? date.toISOString() : null,
        set: (date) => date ? new Date(date) : null
    },
    notes: String,
    isRework: {
        type: Boolean,
        default: false
    },
    reworkReason: {
        type: String,
        trim: true
    },
    reworkOrderNumber: {
        type: String,
        trim: true
    },
    orderImage: {
        type: String,
        required: false
    },
    createdAt: {
        type: Date,
        default: Date.now,
        get: (date) => date ? date.toISOString() : null
    },
    updatedAt: {
        type: Date,
        default: Date.now,
        get: (date) => date ? date.toISOString() : null
    }
},
    { collection: 'orders' });

// Update the updatedAt timestamp before saving
orderSchema.pre('save', function (next) {
    this.updatedAt = new Date();
    next();
});

export default orderSchema;
