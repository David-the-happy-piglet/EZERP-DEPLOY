import express from 'express';
import bcrypt from 'bcryptjs';
import UserDAO from './dao.js';
import { UserRole } from './schema.js';
import { verifySession } from '../middleware/auth.js';

const router = express.Router();

// User management routes
router.get('/', verifySession, async (req, res) => {
    try {
        const users = await UserDAO.getAllUsers();
        // Remove sensitive data before sending
        const sanitizedUsers = users.map(user => ({
            _id: user._id,
            username: user.username,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
        }));
        res.json(sanitizedUsers);
    } catch (error) {
        console.error('Error in getAllUsers:', error);
        res.status(500).json({ message: 'Error fetching users', error: error.message });
    }
});

router.post('/', verifySession, async (req, res) => {
    try {
        // Check if user is admin or HR
        if (req.session.user.role !== UserRole.ADMIN && req.session.user.role !== UserRole.HR) {
            return res.status(403).json({ message: 'Unauthorized' });
        }

        const { username, password, firstName, lastName, role } = req.body;

        // Check if username already exists
        const existingUser = await UserDAO.getUserByUsername(username);
        if (existingUser) {
            return res.status(400).json({ message: 'Username already exists' });
        }

        // Create user with plain text password
        const user = await UserDAO.createUser({
            username,
            password, // Store as plain text
            firstName,
            lastName,
            role: role || UserRole.GUEST
        });

        // Return user info without sensitive data
        res.status(201).json({
            _id: user._id,
            username: user.username,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
        });
    } catch (error) {
        console.error('Error creating user:', error);
        res.status(500).json({ message: error.message || 'Error creating user' });
    }
});

router.put('/:id', verifySession, async (req, res) => {
    try {
        const userId = req.params.id;
        const { firstName, lastName, role, password } = req.body;
        const updateData = { firstName, lastName };
        const manager = [UserRole.ADMIN, UserRole.HR].includes(req.session.user.role);

        // Check if user is admin, HR, or updating their own profile
        if (req.session.user.role !== UserRole.ADMIN &&
            req.session.user.role !== UserRole.HR &&
            req.session.user.id !== userId) {
            return res.status(403).json({ message: 'Unauthorized' });
        }

        // Don't allow updating password through this route
        if (password) {
            return res.status(400).json({ message: 'Use change-password route to update password' });
        }
        if (role !== undefined) {
            if (!manager) return res.status(403).json({ message: '无权修改用户角色' });
            if (!Object.values(UserRole).includes(role)) return res.status(400).json({ message: '无效角色' });
            updateData.role = role;
        }

        const updatedUser = await UserDAO.updateUser(userId, updateData);
        if (!updatedUser) {
            return res.status(404).json({ message: 'User not found' });
        }

        const { _id, username } = updatedUser;
        res.json({ _id, username, firstName: updatedUser.firstName, lastName: updatedUser.lastName, role: updatedUser.role });
    } catch (error) {
        res.status(500).json({ message: 'Error updating user' });
    }
});

router.delete('/:id', verifySession, async (req, res) => {
    try {
        const userId = req.params.id;

        // Check if user is admin or HR
        if (req.session.user.role !== UserRole.ADMIN && req.session.user.role !== UserRole.HR) {
            return res.status(403).json({ message: 'Unauthorized' });
        }

        const deletedUser = await UserDAO.deleteUser(userId);
        if (!deletedUser) {
            return res.status(404).json({ message: 'User not found' });
        }

        res.json({ message: 'User deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: 'Error deleting user' });
    }
});

export default router; 