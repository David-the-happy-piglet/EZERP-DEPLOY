import mongoose from 'mongoose';
import supplierSchema from './schema.js';

export default mongoose.model('Supplier', supplierSchema);
