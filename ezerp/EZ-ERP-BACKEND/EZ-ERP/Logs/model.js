import mongoose from 'mongoose';
import logSchema from './schema.js';

const Log = mongoose.model('Log', logSchema);

export default Log;

