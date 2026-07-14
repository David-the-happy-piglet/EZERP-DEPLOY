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

export const ProcessStepType = {
    CUTTING: 'CUTTING',
    MACHINING: 'MACHINING',
    SURFACE: 'SURFACE',
    SECONDARY_MACHINING: 'SECONDARY_MACHINING',
    WIRE_THREAD_INSERT: 'WIRE_THREAD_INSERT'
};

export const FeedbackStatus = {
    PROCESSING: '处理中',
    RESOLVED: '已处理'
};

const customerFeedbackSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true
    },
    content: {
        type: String,
        required: true,
        trim: true
    },
    status: {
        type: String,
        enum: Object.values(FeedbackStatus),
        default: FeedbackStatus.PROCESSING
    },
    createdBy: {
        type: String,
        trim: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

const productionProcessStepSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true
    },
    type: {
        type: String,
        enum: Object.values(ProcessStepType),
        required: true
    },
    sequence: {
        type: Number,
        required: true,
        min: 1
    },
    cuttingInfo: {
        ingotNumber: String,
        blankQuantity: Number,
        material: String,
        supplementQuantity: Number,
        materialDensity: Number,
        materialWeight: Number,
        blankSize: String,
        cuttingArea: Number,
        machiningSize: String
    },
    machiningInfo: {
        machiningTime: Number,
        tooling: String,
        machineNumber: String
    },
    surfaceInfo: {
        surfaceType: String,
        surfaceUnitPrice: Number,
        surfaceArea: Number
    },
    secondaryMachiningInfo: {
        machiningTime: Number,
        tooling: String,
        machineNumber: String
    },
    wireThreadInsertInfo: {
        insertModel: String,
        insertQuantity: Number
    },
    updatedBy: String,
    updatedAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false });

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
        },
        customerAccepted: {
            type: Boolean,
            default: false
        },
        customerAcceptedAt: Date,
        customerFeedback: {
            type: [customerFeedbackSchema],
            default: []
        },
        productionProcess: {
            type: [productionProcessStepSchema],
            default: []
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
