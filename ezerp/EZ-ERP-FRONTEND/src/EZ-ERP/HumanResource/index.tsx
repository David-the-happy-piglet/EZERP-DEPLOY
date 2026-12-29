import { useState, useEffect } from 'react';
import { Table, Button, Modal, Form, Alert, Row, Col, Card } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { UserRole, hasAnyRole } from '../utils/roles';
import { authService, requestError } from '../services/api';
import { getRoleDisplay } from '../utils/translations';

export { UserRole } from '../utils/roles';

interface User {
    _id: string;
    username: string;
    firstName: string;
    lastName: string;
    role: UserRole;
}

interface UserFormData {
    username: string;
    password?: string;
    firstName: string;
    lastName: string;
    role: UserRole;
}

export default function HumanResource() {
    const [users, setUsers] = useState<User[]>([]);
    const [filteredUsers, setFilteredUsers] = useState<User[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedRole, setSelectedRole] = useState<UserRole | 'ALL'>('ALL');
    const [showModal, setShowModal] = useState(false);
    const [selectedUser, setSelectedUser] = useState<User | null>(null);
    const [error, setError] = useState('');
    const [formData, setFormData] = useState<UserFormData>({
        username: '',
        password: '',
        firstName: '',
        lastName: '',
        role: UserRole.GUEST
    });

    const currentUser = useSelector((state: RootState) => state.accountReducer.currentUser);
    const canManageUsers = hasAnyRole(currentUser, UserRole.ADMIN, UserRole.HR);

    useEffect(() => {
        fetchUsers();
    }, []);

    useEffect(() => {
        let filtered = users;

        // Apply role filter
        if (selectedRole !== 'ALL') {
            filtered = filtered.filter(user => user.role === selectedRole);
        }

        // Apply search filter
        if (searchTerm.trim() !== '') {
            const term = searchTerm.trim().toLowerCase();
            filtered = filtered.filter(user =>
                user.username.toLowerCase().includes(term) ||
                `${user.lastName}${user.firstName}`.toLowerCase().includes(term) ||
                (user.role || '').toLowerCase().includes(term) || getRoleDisplay(user.role).includes(term)
            );
        }

        setFilteredUsers(filtered);
    }, [searchTerm, selectedRole, users]);

    const fetchUsers = async () => {
        try {
            const response = await authService.getAllUsers();
            setUsers(response.data as User[]);
            setFilteredUsers(response.data as User[]);
        } catch (err) {
            setError(requestError(err, '人员列表加载失败'));
        }
    };

    const handleShowModal = (user?: User) => {
        setError('');
        if (user) {
            setSelectedUser(user);
            setFormData({
                username: user.username,
                password: '',
                firstName: user.firstName,
                lastName: user.lastName,
                role: user.role
            });
        } else {
            setSelectedUser(null);
            setFormData({
                username: '',
                password: '',
                firstName: '',
                lastName: '',
                role: UserRole.GUEST
            });
        }
        setShowModal(true);
    };

    const handleCloseModal = () => {
        setError('');
        setShowModal(false);
        setSelectedUser(null);
        setFormData({
            username: '',
            password: '',
            firstName: '',
            lastName: '',
            role: UserRole.GUEST
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            if (selectedUser) {
                const { firstName, lastName, role } = formData;
                await authService.updateUser(selectedUser._id, {
                    firstName, lastName,
                    ...(role !== selectedUser.role ? { role } : {})
                });
            } else {
                if (!formData.password) {
                    setError('新增用户需填写初始密码');
                    return;
                }
                await authService.createUser({
                    username: formData.username,
                    password: formData.password,
                    firstName: formData.firstName,
                    lastName: formData.lastName,
                    role: formData.role
                });
            }
            fetchUsers();
            handleCloseModal();
        } catch (err) {
            setError(requestError(err, '保存失败，请核对账号信息'));
        }
    };

    const handleDelete = async (userId: string) => {
        if (window.confirm('确定删除该账号？此操作无法撤销。')) {
            try {
                await authService.deleteUser(userId);
                fetchUsers();
            } catch (err) {
                setError(requestError(err, '删除账号失败'));
            }
        }
    };

    return (
        <div className="h-100">
            <Card className="h-100">
                <Card.Header>
                    <h2 className="mb-0">用户管理</h2>
                </Card.Header>
                <Card.Body className="overflow-auto">
                    {error && !showModal && <Alert variant="danger" className="mb-3">{error}</Alert>}

                    <div className="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-3">
                        <div className="d-flex flex-wrap gap-2">
                            <Form.Control
                                type="text"
                                placeholder="搜索用户名、姓名或角色" aria-label="搜索人员"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                style={{ width: '300px' }}
                            />
                            <Form.Select
                                aria-label="按角色筛选" value={selectedRole}
                                onChange={(e) => setSelectedRole(e.target.value as UserRole | 'ALL')}
                                style={{ width: '200px' }}
                            >
                                <option value="ALL">所有角色</option>
                                {Object.values(UserRole).map(role => <option key={role} value={role}>{getRoleDisplay(role)}</option>)}
                            </Form.Select>
                        </div>
                        {canManageUsers && (
                            <Button variant="primary" onClick={() => handleShowModal()}>
                                添加新用户
                            </Button>
                        )}
                    </div>

                    <div className="erp-table-wrap">
                        <Table hover responsive className="erp-records">
                            <thead>
                                <tr>
                                    <th>用户名</th>
                                    <th>姓名</th>
                                    <th>角色</th>
                                    {canManageUsers && <th>操作</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {filteredUsers.map(user => (
                                    <tr key={user._id}>
                                        <td data-label="用户名">{user.username}</td>
                                        <td data-label="姓名">{`${user.lastName}${user.firstName}`}</td>
                                        <td data-label="角色">{getRoleDisplay(user.role)}</td>
                                        {canManageUsers && (
                                            <td data-label="操作">
                                                <Button variant="outline-primary" size="sm" className="me-2" onClick={() => handleShowModal(user)}>
                                                    编辑
                                                </Button>
                                                <Button variant="outline-danger" size="sm" onClick={() => handleDelete(user._id)}>
                                                    删除
                                                </Button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                                {filteredUsers.length === 0 && <tr><td colSpan={canManageUsers ? 4 : 3}
                                    className="text-center text-muted">没有符合条件的账号</td></tr>}
                            </tbody>
                        </Table>
                    </div>
                </Card.Body>
            </Card>

            <Modal show={showModal} onHide={handleCloseModal} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>{selectedUser ? '编辑用户' : '创建新用户'}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {error && <Alert variant="danger">{error}</Alert>}
                    <Form onSubmit={handleSubmit}>
                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3" controlId="user-username">
                                    <Form.Label>用户名</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={formData.username}
                                        onChange={(e) => setFormData({ ...formData, username: e.target.value })}
                                        required
                                        disabled={!!selectedUser}
                                    />
                                </Form.Group>
                            </Col>
                            {!selectedUser && <Col md={6}>
                                <Form.Group className="mb-3" controlId="user-initial-password">
                                    <Form.Label>初始密码</Form.Label>
                                    <Form.Control
                                        type="password"
                                        value={formData.password}
                                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                                        required autoComplete="new-password"
                                    />
                                </Form.Group>
                            </Col>}
                        </Row>

                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3" controlId="user-first">
                                    <Form.Label>名</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={formData.firstName}
                                        onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                                        required
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group className="mb-3" controlId="user-last">
                                    <Form.Label>姓</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={formData.lastName}
                                        onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                                        required
                                    />
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3" controlId="user-role">
                                    <Form.Label>角色</Form.Label>
                                    <Form.Select
                                        value={formData.role}
                                        onChange={(e) => setFormData({ ...formData, role: e.target.value as UserRole })}
                                        required
                                    >
                                        {Object.values(UserRole).map(role => <option key={role} value={role}>{getRoleDisplay(role)}</option>)}
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                        </Row>

                        <div className="d-flex justify-content-end">
                            <Button variant="secondary" className="me-2" onClick={handleCloseModal}>
                                取消
                            </Button>
                            <Button variant="primary" type="submit">
                                {selectedUser ? '更新' : '创建'}
                            </Button>
                        </div>
                    </Form>
                </Modal.Body>
            </Modal>
        </div>
    );
}