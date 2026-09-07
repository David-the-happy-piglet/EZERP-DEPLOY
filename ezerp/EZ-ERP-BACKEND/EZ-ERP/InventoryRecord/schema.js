import mongoose from 'mongoose';

const inventoryRecordSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true,
        unique: true
    },
    items:
        [{
            itemId: {
                type: String,
                ref: 'Item',
                required: true
            },
            quantity: {
                type: Number,
                required: true
            }
        }],
    type: {
        type: String,
        enum: ['in', 'out'],
        required: true
    },
    byUser: {
        type: String,
        ref: 'User',
        required: true
    },
    SizeQChecked: {
        type: Boolean,
        required: true,
        default: false
    },
    SizeQCheckedBy: {
        type: String,
        ref: 'User',
    },
    SizeQCheckedAt: {
        type: Date,
        required: true,
        default: Date.now
    },
    AppearanceQChecked: {
        type: Boolean,
        required: true,
        default: false
    },
    AppearanceQCheckedBy: {
        type: String,
        ref: 'User',
    },
    AppearanceQCheckedAt: {
        type: Date,
        required: true,
        default: Date.now
    },
    signed: {
        type: Boolean,
        required: true,
        default: false
    },
    signedBy: {
        type: String,
        ref: 'User',
        required: function() {
            return this.signed;
        }
    },
    financeConfirmed: {
        type: Boolean,
        required: true,
        default: false
    },
    financeConfirmedBy: {
        type: String,
        ref: 'User'
    },
    financeConfirmedAt: {
        type: Date
    },
    financeReviewStatus: {
        type: String,
        enum: ['pending', 'changes_requested', 'resubmitted', 'confirmed'],
        default: 'pending'
    },
    financeOpinion: {
        type: String,
        trim: true,
        maxlength: 2000
    },
    financeOpinionBy: {
        type: String,
        ref: 'User'
    },
    financeOpinionAt: {
        type: Date
    },
    financeRevisionBy: {
        type: String,
        ref: 'User'
    },
    financeRevisionAt: {
        type: Date
    },
    producer: {
        type: String,
        trim: true
    },
    producerType: {
        type: String,
        enum: ['employee', 'supplier', ''],
        default: ''
    },
    description: {
        type: String,
        required: false
    },
    SizeQCDescription: {
        type: String,
        required: false
    },
    SizeRejectedItems: [{
        itemId: String,
        quantity: Number,
        reason: String
    }],
    AppearanceQCDescription: {
        type: String,
        required: false
    },
    AppearanceRejectedItems: [{
        itemId: String,
        quantity: Number,
        reason: String
    }],
    orderId: {
        type: String,
        ref: 'Order',
        required: false
    },
    filePath: {
        type: String,
        required: false
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
}, { collection: 'inventoryRecords' });

// Index the list sort and the most common filtered list queries.
inventoryRecordSchema.index({ createdAt: -1 });
inventoryRecordSchema.index({ 'items.itemId': 1, createdAt: -1 });
inventoryRecordSchema.index({ type: 1, createdAt: -1 });
inventoryRecordSchema.index({ byUser: 1, createdAt: -1 });

export default inventoryRecordSchema;
