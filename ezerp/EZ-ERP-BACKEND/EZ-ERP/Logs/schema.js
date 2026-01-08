import mongoose from 'mongoose';

const logSchema = new mongoose.Schema({
    _id: {
        type: String,
        required: true
    },
    user: {
        type: String,
        required: false, // May be null for public routes or if auth failed
        default: 'System'
    },
    module: {
        type: String,
        required: true
    },
    action: {
        type: String,
        enum: ['CREATE', 'READ', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'UPLOAD', 'OTHER'],
        required: true
    },
    method: {
        type: String,
        required: true
    },
    path: {
        type: String,
        required: true
    },
    content: {
        type: mongoose.Schema.Types.Mixed,
        required: false
    },
    ip: {
        type: String,
        required: false
    },
    statusCode: {
        type: Number,
        required: false
    },
    timestamp: {
        type: Date,
        default: Date.now
    }
}, { collection: 'logs' });

export default logSchema;

