import mongoose from 'mongoose';
// Removed unused import of order schema to avoid ESM resolution errors in Docker

export const itemType = {
    PRODUCT: 'PRODUCT',
    MATERIAL: 'MATERIAL',
    CUTTING_SEMI_PRODUCT: 'CUTTING_SEMI_PRODUCT',
    SEMI_PRODUCT: 'SEMI_PRODUCT',
    DEFECTIVE_PRODUCT: 'DEFECTIVE_PRODUCT',
    RESERVED_PRODUCT: 'RESERVED_PRODUCT',
    OTHER: 'OTHER'
};


const itemSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true,
        unique: true
    },
    designNumber: {
        type: String,
        required: function() { return this.type !== itemType.MATERIAL; }
    },
    version: {
        type: String,
        default: 'V1',
        trim: true
    },

    name: {
        type: String,
        required: true
    },
    type: {    
        type: String,
        enum: Object.values(itemType),
        required: true
    },

    quantity: {
        type: Number,
        required: true
    },
    size: {
        type: String,
        required: function() { return this.type === itemType.MATERIAL; }
    },
    material: {
        type: String,
        trim: true,
        required: function() { return this.type === itemType.MATERIAL; }
    },
    standard: {
        type: String
    },
    weight: {
        type: Number,
        min: 0,
        required: function() { return this.type === itemType.MATERIAL; }
    },
    description: {
        type: String,
    },
    updatedAt: {
        type: Date,
        default: Date.now
    },
    folderPath: {
        type: String,
    },
    orderNumber: {
        type: String,
        trim: true,
        default: ''
    }
});

export default itemSchema;
