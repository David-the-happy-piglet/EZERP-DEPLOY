import { useEffect, useState } from 'react';
import { Alert, Button, Card, Form, Modal, Spinner, Table } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { supplierService } from '../services/api';
import type { Supplier } from '../types';
import { hasAnyRole, Role } from '../utils/roles';

const emptySupplier = {
    companyName: '',
    CompanyNickname: '',
    name: '',
    department: '',
    position: '',
    phone: '',
    address: '',
    notes: ''
};

export default function SupplierManagement() {
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const canManage = hasAnyRole(currentUser, Role.ADMIN, Role.INVENTORY, Role.PMANAGER, Role.MKT);
    const [suppliers, setSuppliers] = useState<Supplier[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [showModal, setShowModal] = useState(false);
    const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
    const [formData, setFormData] = useState(emptySupplier);

    useEffect(() => {
        fetchSuppliers();
    }, []);

    const fetchSuppliers = async () => {
        try {
            setLoading(true);
            const response = await supplierService.getAll();
            setSuppliers((response.data as Supplier[]) || []);
            setError(null);
        } catch (err) {
            console.error('Failed to fetch suppliers:', err);
            setError('获取供应商失败');
        } finally {
            setLoading(false);
        }
    };

    const filteredSuppliers = suppliers.filter(supplier => {
        const term = searchTerm.toLowerCase();
        return !term ||
            supplier.companyName.toLowerCase().includes(term) ||
            supplier.CompanyNickname.toLowerCase().includes(term) ||
            supplier.name.toLowerCase().includes(term) ||
            (supplier.phone || '').toLowerCase().includes(term);
    });

    const openCreateModal = () => {
        setEditingSupplier(null);
        setFormData(emptySupplier);
        setShowModal(true);
    };

    const openEditModal = (supplier: Supplier) => {
        setEditingSupplier(supplier);
        setFormData({
            companyName: supplier.companyName || '',
            CompanyNickname: supplier.CompanyNickname || '',
            name: supplier.name || '',
            department: supplier.department || '',
            position: supplier.position || '',
            phone: supplier.phone || '',
            address: supplier.address || '',
            notes: supplier.notes || ''
        });
        setShowModal(true);
    };

    const handleSubmit = async () => {
        if (!formData.companyName || !formData.CompanyNickname || !formData.name) {
            setError('请填写公司名称、简称和联系人');
            return;
        }
        try {
            if (editingSupplier) {
                await supplierService.update(editingSupplier._id, formData);
            } else {
                await supplierService.create(formData);
            }
            setShowModal(false);
            await fetchSuppliers();
        } catch (err: any) {
            setError(err.response?.data?.error || '保存供应商失败');
        }
    };

    const handleDelete = async (supplier: Supplier) => {
        if (!window.confirm(`确定删除供应商 "${supplier.CompanyNickname}" 吗？`)) return;
        try {
            await supplierService.delete(supplier._id);
            await fetchSuppliers();
        } catch (err: any) {
            setError(err.response?.data?.error || '删除供应商失败');
        }
    };

    if (loading) {
        return (
            <div className="h-100 d-flex justify-content-center align-items-center">
                <Spinner animation="border" />
            </div>
        );
    }

    return (
        <div className="h-100">
            <Card className="h-100">
                <Card.Header>
                    <h2 className="mb-0">供应商</h2>
                </Card.Header>
                <Card.Body className="overflow-auto">
                    {error && <Alert variant="danger" onClose={() => setError(null)} dismissible>{error}</Alert>}
                    <div className="d-flex justify-content-between align-items-center mb-3">
                        <Form.Control
                            type="text"
                            placeholder="按公司、简称、联系人或电话搜索..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            style={{ width: 360 }}
                        />
                        {canManage && <Button onClick={openCreateModal}>添加供应商</Button>}
                    </div>
                    <Table hover responsive className="erp-records">
                        <thead>
                            <tr>
                                <th>公司名称</th>
                                <th>简称</th>
                                <th>联系人</th>
                                <th>部门</th>
                                <th>职位</th>
                                <th>电话</th>
                                <th>地址</th>
                                <th>备注</th>
                                {canManage && <th>操作</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {filteredSuppliers.map(supplier => (
                                <tr key={supplier._id}>
                                    <td data-label="公司名称">{supplier.companyName}</td>
                                    <td data-label="简称">{supplier.CompanyNickname}</td>
                                    <td data-label="联系人">{supplier.name}</td>
                                    <td data-label="部门">{supplier.department || '-'}</td>
                                    <td data-label="职位">{supplier.position || '-'}</td>
                                    <td data-label="电话">{supplier.phone || '-'}</td>
                                    <td data-label="地址">{supplier.address || '-'}</td>
                                    <td data-label="备注">{supplier.notes || '-'}</td>
                                    {canManage && (
                                        <td data-label="操作">
                                            <Button size="sm" variant="outline-primary" className="me-2" onClick={() => openEditModal(supplier)}>
                                                编辑
                                            </Button>
                                            <Button size="sm" variant="outline-danger" onClick={() => handleDelete(supplier)}>
                                                删除
                                            </Button>
                                        </td>
                                    )}
                                </tr>
                            ))}
                            {filteredSuppliers.length === 0 && (
                                <tr>
                                    <td colSpan={canManage ? 9 : 8} className="text-center text-muted">暂无供应商</td>
                                </tr>
                            )}
                        </tbody>
                    </Table>
                </Card.Body>
            </Card>

            <Modal show={showModal} onHide={() => setShowModal(false)} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>{editingSupplier ? '编辑供应商' : '添加供应商'}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form>
                        <Form.Group className="mb-3">
                            <Form.Label>公司名称 *</Form.Label>
                            <Form.Control value={formData.companyName} onChange={(e) => setFormData({ ...formData, companyName: e.target.value })} />
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>简称 *</Form.Label>
                            <Form.Control value={formData.CompanyNickname} onChange={(e) => setFormData({ ...formData, CompanyNickname: e.target.value })} />
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>联系人 *</Form.Label>
                            <Form.Control value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} />
                        </Form.Group>
                        <div className="row">
                            <Form.Group className="mb-3 col-md-6">
                                <Form.Label>部门</Form.Label>
                                <Form.Control value={formData.department} onChange={(e) => setFormData({ ...formData, department: e.target.value })} />
                            </Form.Group>
                            <Form.Group className="mb-3 col-md-6">
                                <Form.Label>职位</Form.Label>
                                <Form.Control value={formData.position} onChange={(e) => setFormData({ ...formData, position: e.target.value })} />
                            </Form.Group>
                        </div>
                        <Form.Group className="mb-3">
                            <Form.Label>电话</Form.Label>
                            <Form.Control value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} />
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>地址</Form.Label>
                            <Form.Control value={formData.address} onChange={(e) => setFormData({ ...formData, address: e.target.value })} />
                        </Form.Group>
                        <Form.Group className="mb-3">
                            <Form.Label>备注</Form.Label>
                            <Form.Control as="textarea" rows={3} value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} />
                        </Form.Group>
                    </Form>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowModal(false)}>取消</Button>
                    <Button onClick={handleSubmit}>保存</Button>
                </Modal.Footer>
            </Modal>
        </div>
    );
}
