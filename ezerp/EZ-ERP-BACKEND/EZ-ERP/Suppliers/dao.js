import Supplier from './model.js';
import { v4 as uuidv4 } from 'uuid';

class SupplierDAO {
    async createSupplier(supplierData) {
        try {
            const supplier = new Supplier({
                ...supplierData,
                _id: supplierData._id || `SUP-${uuidv4().substring(0, 8)}`,
                createdAt: new Date(),
                updatedAt: new Date()
            });
            return await supplier.save();
        } catch (error) {
            throw new Error(`Error creating supplier: ${error.message}`);
        }
    }

    async getAllSuppliers() {
        try {
            return await Supplier.find({}).sort({ createdAt: -1 });
        } catch (error) {
            throw new Error(`Error fetching suppliers: ${error.message}`);
        }
    }

    async getSupplierById(id) {
        try {
            return await Supplier.findById(id);
        } catch (error) {
            throw new Error(`Error finding supplier: ${error.message}`);
        }
    }

    async searchSuppliers(query) {
        try {
            const searchRegex = new RegExp(query, 'i');
            return await Supplier.find({
                $or: [
                    { companyName: searchRegex },
                    { CompanyNickname: searchRegex },
                    { name: searchRegex }
                ]
            }).sort({ createdAt: -1 });
        } catch (error) {
            throw new Error(`Error searching suppliers: ${error.message}`);
        }
    }

    async updateSupplier(id, updateData) {
        try {
            return await Supplier.findByIdAndUpdate(
                id,
                { ...updateData, updatedAt: new Date() },
                { new: true, runValidators: true }
            );
        } catch (error) {
            throw new Error(`Error updating supplier: ${error.message}`);
        }
    }

    async deleteSupplier(id) {
        try {
            return await Supplier.findByIdAndDelete(id);
        } catch (error) {
            throw new Error(`Error deleting supplier: ${error.message}`);
        }
    }
}

export default new SupplierDAO();
