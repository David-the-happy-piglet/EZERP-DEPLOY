import { normalizeVersion, compareVersions } from '../utils/productVersion';
import { useState, useEffect } from 'react';
import { Card, Button, Table, Badge, Alert, Spinner, Container, Row, Col, Form, Modal } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { itemService } from '../services/api';
import type { Item } from '../types';
import AddItemStatusModal from './AddItemStatusModal';

type SortField = 'designNumber' | 'version' | 'name' | 'type' | 'quantity' | 'createdAt';
type SortDirection = 'asc' | 'desc';
const PAGE_SIZE = 30;

export default function ProductManagement() {
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [items, setItems] = useState<Item[]>([]);
    const [filteredItems, setFilteredItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [typeFilter, setTypeFilter] = useState('');
    const [sortField, setSortField] = useState<SortField>('createdAt');
    const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
    const [currentPage, setCurrentPage] = useState(1);

    // Modal states
    const [showModal, setShowModal] = useState(false);
    const [showStatusModal, setShowStatusModal] = useState(false);
    const [showFilesModal, setShowFilesModal] = useState(false);
    const [selectedItemFiles, setSelectedItemFiles] = useState<{name: string, path: string}[]>([]);
    const [filesLoading, setFilesLoading] = useState(false);
    const [editingItem, setEditingItem] = useState<Item | null>(null);
    const [formData, setFormData] = useState({
        name: '',
        type: 'PRODUCT' as Item['type'],
        designNumber: '',
        version: 'V1',
        orderNumber: '',
        size: '',
        material: '',
        standard: '',
        weight: 0,
        description: '',
        quantity: 0, // Default to 0 for new items
        createMachiningSemiProduct: true
    });
    const [submitting, setSubmitting] = useState(false);
    const [deleteLoading, setDeleteLoading] = useState<string | null>(null); // Item ID being deleted

    // Check permissions for modification
    const canManageItems = currentUser && ['ADMIN', 'PMANAGER', 'INVENTORY', 'MKT'].includes(currentUser.role);

    useEffect(() => {
        fetchItems();
    }, []);

    useEffect(() => {
        filterAndSortItems();
    }, [items, searchTerm, typeFilter, sortField, sortDirection]);

    const fetchItems = async () => {
        try {
            setLoading(true);
            const response = await itemService.getAll();
            setItems((response.data as Item[]) || []);
        } catch (err: any) {
            console.error('Failed to fetch items:', err);
            setError('加载物品数据失败');
        } finally {
            setLoading(false);
        }
    };

    const filterAndSortItems = () => {
        let filtered = [...items];

        if (searchTerm) {
            filtered = filtered.filter(item =>
                item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                item._id.toLowerCase().includes(searchTerm.toLowerCase()) ||
                (item.designNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                (item.orderNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                (item.description && item.description.toLowerCase().includes(searchTerm.toLowerCase()))
                || normalizeVersion(item.version).toLowerCase().includes(searchTerm.toLowerCase())
            );
        }

        if (typeFilter) {
            filtered = filtered.filter(item => item.type === typeFilter);
        }

        filtered.sort((a, b) => {
            let aValue: any, bValue: any;

            switch (sortField) {
                case 'designNumber':
                    aValue = (a.designNumber || '').toLowerCase();
                    bValue = (b.designNumber || '').toLowerCase();
                    break;
                case 'version':
                    return compareVersions(a.version, b.version) * (sortDirection === 'asc' ? 1 : -1);
                case 'name':
                    aValue = a.name.toLowerCase();
                    bValue = b.name.toLowerCase();
                    break;
                case 'type':
                    aValue = a.type;
                    bValue = b.type;
                    break;
                case 'quantity':
                    aValue = a.quantity;
                    bValue = b.quantity;
                    break;
                case 'createdAt':
                    aValue = new Date(a.createdAt || 0).getTime();
                    bValue = new Date(b.createdAt || 0).getTime();
                    break;
                default:
                    return 0;
            }

            if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
            if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
            return 0;
        });

        setFilteredItems(filtered);
        setCurrentPage(1);
    };

    const handleViewFiles = async (item: Item) => {
        setEditingItem(item);
        setFilesLoading(true);
        setShowFilesModal(true);
        try {
            const response = await itemService.getFiles(item._id);
            setSelectedItemFiles(response.data as { name: string; path: string }[]);
        } catch (err) {
            console.error('Failed to fetch item files:', err);
            alert('加载文件列表失败');
        } finally {
            setFilesLoading(false);
        }
    };

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            setSortField(field);
            setSortDirection('asc');
        }
    };

    const getSortIcon = (field: SortField) => {
        if (sortField !== field) return null;
        return sortDirection === 'asc' ? ' ↑' : ' ↓';
    };

    const handleCreate = () => {
        setEditingItem(null);
        setFormData({
            name: '',
            type: 'PRODUCT',
            designNumber: '',
            version: 'V1',
            orderNumber: '',
            size: '',
            material: '',
            standard: '',
            weight: 0,
            description: '',
            quantity: 0, // Default to 0 for new items
            createMachiningSemiProduct: true
        });
        setShowModal(true);
    };

    const handleEdit = (item: Item) => {
        setEditingItem(item);
        setFormData({
            name: item.name,
            type: item.type,
            designNumber: item.designNumber || '',
            version: normalizeVersion(item.version),
            orderNumber: item.orderNumber || '',
            size: item.size || '',
            material: item.material || item.standard || '',
            standard: item.standard || '',
            weight: item.weight || 0,
            description: item.description || '',
            quantity: item.quantity,
            createMachiningSemiProduct: true
        });
        setShowModal(true);
    };

    const handleDelete = async (item: Item) => {
        if (item.quantity > 0) {
            alert('无法删除：该物品库存数量大于0。请先进行出库操作将库存清零。');
            return;
        }

        if (!window.confirm(`确定要删除物品 "${item.name}" 吗？此操作无法撤销。`)) {
            return;
        }

        try {
            setDeleteLoading(item._id);
            await itemService.delete(item._id);
            // Optimistic update
            setItems(prev => prev.filter(i => i._id !== item._id));
            setDeleteLoading(null);
        } catch (err: any) {
            console.error('Delete failed:', err);
            alert(err.response?.data?.message || '删除失败');
            setDeleteLoading(null);
        }
    };

    const handleSubmit = async () => {
        if (!formData.name || !formData.type) {
            alert('请填写名称和类型');
            return;
        }
        if (formData.type === 'MATERIAL') {
            if (!formData.size || !formData.material || !formData.weight) {
                alert('原料必须填写锭子号/名称、材质、尺寸和重量');
                return;
            }
        } else if (!formData.designNumber || !formData.orderNumber) {
            alert('非原料物品必须填写图号和订单号');
            return;
        }

        setSubmitting(true);
        try {
            let savedItem: Item;
            if (editingItem) {
                // Update
                const response = await itemService.update(editingItem._id, {
                    name: formData.name,
                    type: formData.type,
                    designNumber: formData.type === 'MATERIAL' ? undefined : formData.designNumber,
                    version: normalizeVersion(formData.version),
                    orderNumber: formData.type === 'MATERIAL' ? '' : formData.orderNumber,
                    size: formData.size,
                    material: formData.material,
                    standard: formData.standard,
                    weight: formData.type === 'MATERIAL' ? Number(formData.weight) : undefined,
                    description: formData.description
                    // Note: quantity is not updated here to prevent bypassing inventory records
                });
                savedItem = response.data as Item;
            } else {
                // Create
                const response = await itemService.create({
                    name: formData.name,
                    type: formData.type,
                    designNumber: formData.type === 'MATERIAL' ? undefined : formData.designNumber,
                    version: normalizeVersion(formData.version),
                    orderNumber: formData.type === 'MATERIAL' ? '' : formData.orderNumber,
                    quantity: 0, // Always 0 for new items
                    size: formData.size,
                    material: formData.material,
                    standard: formData.standard,
                    weight: formData.type === 'MATERIAL' ? Number(formData.weight) : undefined,
                    description: formData.description,
                    createMachiningSemiProduct: formData.createMachiningSemiProduct
                });
                savedItem = response.data as Item;
            }

            // Update list
            if (editingItem) {
                setItems(prev => prev.map(i => i._id === savedItem._id ? savedItem : i));
            } else {
                setItems(prev => [savedItem, ...prev]);
            }

            setShowModal(false);
        } catch (err: any) {
            console.error('Operation failed:', err);
            alert(err.response?.data?.message || '操作失败');
        } finally {
            setSubmitting(false);
        }
    };

    const getTypeBadge = (type: string) => {
        switch (type) {
            case 'PRODUCT':
                return <Badge bg="success">产品</Badge>;
            case 'MATERIAL':
                return <Badge bg="primary">原料</Badge>;
            case 'CUTTING_SEMI_PRODUCT':
                return <Badge bg="info">线切割半成品</Badge>;
            case 'SEMI_PRODUCT':
                return <Badge bg="warning">机加工半成品</Badge>;
            case 'DEFECTIVE_PRODUCT':
                return <Badge bg="danger">不合格品</Badge>;
            case 'RESERVED_PRODUCT':
                return <Badge bg="secondary">备品</Badge>;
            case 'OTHER':
                return <Badge bg="info">其他</Badge>;
            default:
                return <Badge bg="secondary">{type}</Badge>;
        }
    };

    const getQuantityBadge = (quantity: number) => {
        if (quantity === 0) {
            return <Badge bg="danger">缺货 (0)</Badge>;
        } else if (quantity < 10) {
            return <Badge bg="warning">库存不足 ({quantity})</Badge>;
        } else {
            return <Badge bg="success">{quantity}</Badge>;
        }
    };

    const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
    const paginatedItems = filteredItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    return (
        <Container fluid className="mt-4 px-4">
            <Card>
                <Card.Header className="d-flex justify-content-between align-items-center">
                    <h3 className="mb-0">产品与物料</h3>
                    <div className="d-flex gap-2">
                        {canManageItems && (
                            <>
                                <Button variant="outline-primary" onClick={() => setShowStatusModal(true)}>
                                    添加已有产品状态
                                </Button>
                                <Button variant="success" onClick={handleCreate}>
                                + 新建物品
                            </Button>
                            </>
                        )}
                    </div>
                </Card.Header>
                <Card.Body>
                    {error && <Alert variant="danger" onClose={() => setError(null)} dismissible>{error}</Alert>}
                    
                    {/* Filters */}
                    <Row className="mb-4">
                        <Col md={6}>
                            <Form.Group>
                                <Form.Control
                                    type="text"
                                    placeholder="搜索名称、图号、版本或物品编号"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </Form.Group>
                        </Col>
                        <Col md={6}>
                            <Form.Select
                                value={typeFilter}
                                onChange={(e) => setTypeFilter(e.target.value)}
                            >
                                <option value="">所有类型</option>
                                <option value="PRODUCT">产品</option>
                                <option value="MATERIAL">原料</option>
                                <option value="CUTTING_SEMI_PRODUCT">线切割半成品</option>
                                <option value="SEMI_PRODUCT">机加工半成品</option>
                                <option value="DEFECTIVE_PRODUCT">不合格品</option>
                                <option value="RESERVED_PRODUCT">备品</option>
                                <option value="OTHER">其他</option>
                            </Form.Select>
                        </Col>
                    </Row>

                    {loading ? (
                        <div className="text-center py-4">
                            <Spinner animation="border" />
                        </div>
                    ) : (
                        <Table hover responsive className="erp-records">
                            <thead>
                                <tr>
                                    <th aria-sort={sortField !== 'designNumber' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('designNumber')}>图号{getSortIcon('designNumber')}</button>
                                    </th>
                                    <th aria-sort={sortField !== 'version' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('version')}>版本{getSortIcon('version')}</button>
                                    </th>
                                    <th aria-sort={sortField !== 'name' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('name')}>名称{getSortIcon('name')}</button>
                                    </th>
                                    <th>订单号</th>
                                    <th aria-sort={sortField !== 'type' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('type')}>类型{getSortIcon('type')}</button>
                                    </th>
                                    <th aria-sort={sortField !== 'quantity' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('quantity')}>库存{getSortIcon('quantity')}</button>
                                    </th>
                                    <th>尺寸/材质</th>
                                    <th>备注</th>
                                    <th>图纸</th>
                                    {canManageItems && <th>操作</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedItems.map(item => (
                                    <tr key={item._id}>
                                        <td data-label="图号">{item.type === 'MATERIAL' ? '-' : (item.designNumber || '-')}</td>
                                        <td data-label="版本">{item.type === 'MATERIAL' ? '-' : normalizeVersion(item.version)}</td>
                                        <td data-label="名称">
                                            <div><strong>{item.name}</strong></div>
                                        </td>
                                        <td data-label="订单号">{item.type === 'MATERIAL' ? '-' : (item.orderNumber || '-')}</td>
                                        <td data-label="类型">{getTypeBadge(item.type)}</td>
                                        <td data-label="库存">{getQuantityBadge(item.quantity)}</td>
                                        <td data-label="尺寸与材质">
                                            {item.size && <div>尺寸: {item.size}</div>}
                                            {(item.material || item.standard) && <div>材质: {item.material || item.standard}</div>}
                                            {item.type === 'MATERIAL' && item.weight !== undefined && <div>重量: {item.weight}</div>}
                                        </td>
                                        <td data-label="备注" className="text-muted small" style={{ maxWidth: '250px' }}>
                                            {item.description || '-'}
                                        </td>
                                        <td data-label="图纸">
                                            <div className="d-flex flex-column gap-1">
                                                {item.folderPath ? (
                                                    <Button 
                                                        variant="link" 
                                                        size="sm" 
                                                        className="p-0 text-start"
                                                        onClick={() => handleViewFiles(item)}
                                                    >
                                                        查看所有文件
                                                    </Button>
                                                ) : '-'}
                                            </div>
                                        </td>
                                        {canManageItems && (
                                            <td data-label="操作">
                                                <Button
                                                    variant="outline-primary"
                                                    size="sm"
                                                    className="me-2"
                                                    onClick={() => handleEdit(item)}
                                                >
                                                    编辑
                                                </Button>
                                                <Button
                                                    variant="outline-danger"
                                                    size="sm"
                                                    onClick={() => handleDelete(item)}
                                                    disabled={deleteLoading === item._id}
                                                >
                                                    {deleteLoading === item._id ? '删除中...' : '删除'}
                                                </Button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                                {filteredItems.length === 0 && (
                                    <tr>
                                        <td colSpan={canManageItems ? 10 : 9} className="text-center">暂无数据</td>
                                    </tr>
                                )}
                            </tbody>
                        </Table>
                    )}
                    {filteredItems.length > PAGE_SIZE && (
                        <div className="d-flex justify-content-between align-items-center mt-3">
                            <span className="text-muted small">
                                第 {currentPage} / {totalPages} 页，共 {filteredItems.length} 条
                            </span>
                            <div className="d-flex gap-2">
                                <Button
                                    variant="outline-secondary"
                                    size="sm"
                                    disabled={currentPage === 1}
                                    onClick={() => setCurrentPage(page => Math.max(1, page - 1))}
                                >
                                    上一页
                                </Button>
                                <Button
                                    variant="outline-secondary"
                                    size="sm"
                                    disabled={currentPage === totalPages}
                                    onClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))}
                                >
                                    下一页
                                </Button>
                            </div>
                        </div>
                    )}
                </Card.Body>
            </Card>

            {/* Create/Edit Modal */}
            <Modal show={showModal} onHide={() => setShowModal(false)} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>{editingItem ? '编辑物品' : '新建物品'}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form>
                        <Row>
                            {formData.type !== 'MATERIAL' && (
                                <>
                                    <Col md={6}>
                                        <Form.Group className="mb-3">
                                            <Form.Label>图号 *</Form.Label>
                                            <Form.Control
                                                type="text"
                                                value={formData.designNumber}
                                                onChange={(e) => setFormData({ ...formData, designNumber: e.target.value })}
                                                placeholder="输入图号"
                                                required
                                            />
                                        </Form.Group>
                                    </Col>
                                    <Col md={6}>
                                        <Form.Group className="mb-3">
                                            <Form.Label>版本</Form.Label>
                                            <Form.Control
                                                type="text"
                                                value={formData.version ?? ''} placeholder="V1"
                                                onChange={(e) => setFormData({ ...formData, version: e.target.value })}
                                            />
                                        </Form.Group>
                                    </Col>
                                </>
                            )}
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>{formData.type === 'MATERIAL' ? '锭子号/名称 *' : '名称 *'}</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={formData.name}
                                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    />
                                </Form.Group>
                            </Col>
                            {formData.type !== 'MATERIAL' && (
                                <Col md={6}>
                                    <Form.Group className="mb-3">
                                        <Form.Label>订单号 *</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={formData.orderNumber}
                                            onChange={(e) => setFormData({ ...formData, orderNumber: e.target.value })}
                                            placeholder="输入订单号"
                                        />
                                    </Form.Group>
                                </Col>
                            )}
                        </Row>
                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>类型 *</Form.Label>
                                    <Form.Select
                                        value={formData.type}
                                        onChange={(e) => setFormData({ ...formData, type: e.target.value as Item['type'] })}
                                    >
                                        <option value="PRODUCT">产品</option>
                                        <option value="MATERIAL">原料</option>
                                        <option value="CUTTING_SEMI_PRODUCT">线切割半成品</option>
                                        <option value="SEMI_PRODUCT">机加工半成品</option>
                                        <option value="DEFECTIVE_PRODUCT">不合格品</option>
                                        <option value="RESERVED_PRODUCT">备品</option>
                                        <option value="OTHER">其他</option>
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>尺寸 {formData.type === 'MATERIAL' ? '*' : ''}</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={formData.size}
                                        onChange={(e) => setFormData({ ...formData, size: e.target.value })}
                                    />
                                </Form.Group>
                            </Col>
                        </Row>
                        <Row>
                            <Col md={formData.type === 'MATERIAL' ? 6 : 12}>
                                <Form.Group className="mb-3">
                                    <Form.Label>{formData.type === 'MATERIAL' ? '材质 *' : '材质/标准'}</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={formData.type === 'MATERIAL' ? formData.material : formData.standard}
                                        onChange={(e) => setFormData(
                                            formData.type === 'MATERIAL'
                                                ? { ...formData, material: e.target.value, standard: e.target.value }
                                                : { ...formData, standard: e.target.value }
                                        )}
                                    />
                                </Form.Group>
                            </Col>
                            {formData.type === 'MATERIAL' && (
                                <Col md={6}>
                                    <Form.Group className="mb-3">
                                        <Form.Label>重量 *</Form.Label>
                                        <Form.Control
                                            type="number"
                                            min="0"
                                            value={formData.weight}
                                            onChange={(e) => setFormData({ ...formData, weight: Number(e.target.value) })}
                                        />
                                    </Form.Group>
                                </Col>
                            )}
                        </Row>
                        <Form.Group className="mb-3">
                            <Form.Label>描述</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={3}
                                value={formData.description}
                                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                            />
                        </Form.Group>
                        {!editingItem && formData.type === 'PRODUCT' && (
                            <Form.Group className="mb-3">
                                <Form.Check
                                    type="checkbox"
                                    label="有机加工半成品"
                                    checked={formData.createMachiningSemiProduct}
                                    onChange={(e) => setFormData({ ...formData, createMachiningSemiProduct: e.target.checked })}
                                />
                            </Form.Group>
                        )}
                    </Form>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowModal(false)}>
                        取消
                    </Button>
                    <Button variant="primary" onClick={handleSubmit} disabled={submitting}>
                        {submitting ? '保存中...' : '保存'}
                    </Button>
                </Modal.Footer>
            </Modal>

            <AddItemStatusModal
                show={showStatusModal}
                onClose={() => setShowStatusModal(false)}
                existingItems={items}
                onSuccess={(newItem: Item) => setItems((prev: Item[]) => [newItem, ...prev])}
            />

            {/* Files List Modal */}
            <Modal show={showFilesModal} onHide={() => setShowFilesModal(false)} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>物品文件列表 - {editingItem?.name}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {filesLoading ? (
                        <div className="text-center py-4">
                            <Spinner animation="border" />
                        </div>
                    ) : selectedItemFiles.length > 0 ? (
                        <Table striped bordered hover size="sm">
                            <thead>
                                <tr>
                                    <th>文件名</th>
                                    <th>操作</th>
                                </tr>
                            </thead>
                            <tbody>
                                {selectedItemFiles.map((file: {name: string, path: string}, idx: number) => (
                                    <tr key={idx}>
                                        <td className="text-break">{file.name}</td>
                                        <td>
                                            <Button 
                                                variant="link" 
                                                size="sm"
                                                href={`/files/${file.path}`}
                                                target="_blank"
                                            >
                                                查看/下载
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    ) : (
                        <div className="text-center py-4 text-muted">
                            暂无文件
                        </div>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowFilesModal(false)}>
                        关闭
                    </Button>
                </Modal.Footer>
            </Modal>
        </Container>
    );
}
