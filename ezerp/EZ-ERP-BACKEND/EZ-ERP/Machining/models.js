import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const row = new Schema({
    orderId: String, orderNumber: String, itemId: String, designNumber: String, itemType: String,
    version: String, name: String, machine: String, batchSize: Number, sample: Boolean,
    pieces: Number, perCycle: Number, process: Number, clamp: Number,
    tool: Number, wait: Number, confirmedBy: String, total: Number
}, { _id: false });
const period = new Schema({
    start: String, end: String, duration: Number, rows: [row], minutes: Number
}, { _id: false });
const event = new Schema({
    action: String, by: String, name: String, at: Date, comment: String
}, { _id: false });
const inspection = new Schema({
    recordId: String, designNumber: String, version: String, orderId: String,
    passed: Number, rejected: Number, date: Date
}, { _id: false });

const report = new Schema({
    employeeId: { type: String, required: true, ref: 'User' },
    username: { type: String, required: true },
    date: { type: String, required: true },
    periods: [period], quantity: Number, minutes: Number, note: String,
    status: { type: String, required: true, enum: ['draft', 'submitted', 'reviewed', 'returned', 'approved'] },
    revision: { type: Number, default: 1 },
    history: [event], inspections: [inspection]
}, { timestamps: true, versionKey: false });
report.index({ employeeId: 1, date: 1 }, { unique: true });
report.index({ date: 1, status: 1 });
// Each completed receipt may be counted on only one daily report, including concurrent saves.
report.index({ 'inspections.recordId': 1 }, {
    unique: true, partialFilterExpression: { 'inspections.recordId': { $exists: true } }
});

const assignment = new Schema({
    _id: String, // machining employee ID
    leaderId: { type: String, required: true, ref: 'User' },
    accountantId: { type: String, ref: 'User' },
    updatedBy: String
}, { timestamps: true, versionKey: false });
const attendance = new Schema({
    employeeId: String, month: String, hours: Number, source: String, updatedBy: String
}, { timestamps: true, versionKey: false });
attendance.index({ employeeId: 1, month: 1 }, { unique: true });

export const Report = model('MachiningReport', report, 'machiningReports');
export const Assignment = model('MachiningAssignment', assignment, 'machiningAssignments');
export const Attendance = model('MachiningAttendance', attendance, 'machiningAttendance');
