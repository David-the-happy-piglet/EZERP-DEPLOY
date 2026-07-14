import { useState, useEffect } from 'react';
import { Modal, Button, Form, Table, Alert, Spinner, Row, Col } from 'react-bootstrap';
import { itemService } from '../services/api';
import type { Item } from '../types';

interface AddItemStatusModalProps {
    show: boolean;
    onClose: () => void;
    onSuccess: (newItem: Item) => void;
    existingItems: Item[];
}

const normalizeVersion = (value?: string) => {
    const match = String(value || 'V1').trim().match(/^v?\s*(\d+)$/i);
    return `V${Math.max(1, match ? parseInt(match[1], 10) : 1)}`;
};

export default function AddItemStatusModal({ show, onClose, onSuccess, existingItems }: AddItemStatusModalProps) {
    const [searchTerm, setSearchTerm] = useState('');
    const [filteredProducts, setFilteredAvailableProducts] = useState<Item[]>([]);
    const [selectedBaseItem, setSelectedBaseItem] = useState<Item | null>(null);
    const [newStatus, setNewStatus] = useState<Item['type']>('SEMI_PRODUCT');
    const [newDescription, setNewDescription] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Only show products (type === 'PRODUCT') for selection
    const products = existingItems.filter(item => item.type === 'PRODUCT');

    useEffect(() => {
        if (searchTerm.trim() === '') {
            setFilteredAvailableProducts([]);
        } else {
            const term = searchTerm.toLowerCase();
            const filtered = products.filter(item => 
                (item.name || '').toLowerCase().includes(term) ||
                (item.designNumber || '').toLowerCase().includes(term) ||
                normalizeVersion(item.version).toLowerCase().includes(term)
            );
            setFilteredAvailableProducts(filtered.slice(0, 5));
        }
    }, [searchTerm, existingItems]);

    const handleSelectItem = (item: Item) => {
        setSelectedBaseItem(item);
        setSearchTerm('');
        setFilteredAvailableProducts([]);
        setNewDescription(`由产品 [${item.designNumber}] 转换状态创建`);
    };

    const handleSubmit = async () => {
        if (!selectedBaseItem) {
            setError('请选择一个基础产品');
            return;
        }

        setSubmitting(true);
        setError(null);

        try {
            const payload = {
                name: selectedBaseItem.name,
                designNumber: selectedBaseItem.designNumber,
                version: normalizeVersion(selectedBaseItem.version),
                type: newStatus,
                size: selectedBaseItem.size,
                standard: selectedBaseItem.standard,
                description: newDescription,
                quantity: 0, // New status item starts with 0 inventory
                folderPath: selectedBaseItem.folderPath, // Copy folder path/image
                orderNumber: selectedBaseItem.orderNumber || ''
            };

            const response = await itemService.create(payload);
            onSuccess(response.data as Item);
            handleClose();
        } catch (err: any) {
            console.error('Failed to create item status:', err);
            setError(err.response?.data?.message || '创建失败，请重试');
        } finally {
            setSubmitting(false);
        }
    };

    const handleClose = () => {
        setSelectedBaseItem(null);
        setSearchTerm('');
        setNewStatus('SEMI_PRODUCT');
        setNewDescription('');
        setError(null);
        onClose();
    };

    return (
        <Modal show={show} onHide={handleClose} size="lg">
            <Modal.Header closeButton>
                <Modal.Title>添加已有产品状态</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {error && <Alert variant="danger">{error}</Alert>}

                {!selectedBaseItem ? (
                    <div className="mb-4">
                        <Form.Label className="fw-bold">1. 搜索并选择基础产品 (仅集成品)</Form.Label>
                        <Form.Control
                            type="text"
                            placeholder="输入图号或产品名称搜索..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            autoFocus
                        />
                        
                        {filteredProducts.length > 0 && (
                            <Table hover size="sm" className="mt-2 border shadow-sm">
                                <thead className="table-light">
                                    <tr>
                                        <th>图号</th>
                                        <th>版本</th>
                                        <th>名称</th>
                                        <th>操作</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredProducts.map(item => (
                                        <tr key={item._id}>
                                            <td>{item.designNumber}</td>
                                            <td>{normalizeVersion(item.version)}</td>
                                            <td>{item.name}</td>
                                            <td>
                                                <Button size="sm" variant="outline-primary" onClick={() => handleSelectItem(item)}>
                                                    选择
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        )}
                    </div>
                ) : (
                    <div className="mb-4 p-3 bg-light rounded border">
                        <div className="d-flex justify-content-between align-items-start">
                            <div>
                                <h6 className="mb-1 text-primary">已选择产品：</h6>
                                <p className="mb-0"><strong>[{selectedBaseItem.designNumber} {normalizeVersion(selectedBaseItem.version)}]</strong> {selectedBaseItem.name}</p>
                            </div>
                            <Button size="sm" variant="link" onClick={() => setSelectedBaseItem(null)}>
                                重新选择
                            </Button>
                        </div>
                    </div>
                )}

                {selectedBaseItem && (
                    <>
                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label className="fw-bold">2. 选择新状态</Form.Label>
                                    <Form.Select 
                                        value={newStatus} 
                                        onChange={(e) => setNewStatus(e.target.value as Item['type'])}
                                    >
                                        <option value="CUTTING_SEMI_PRODUCT">线切割半成品</option>
                                        <option value="SEMI_PRODUCT">机加工半成品</option>
                                        <option value="DEFECTIVE_PRODUCT">不合格品</option>
                                        <option value="RESERVED_PRODUCT">备品</option>
                                        <option value="MATERIAL">原料</option>
                                        <option value="OTHER">其他</option>
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                        </Row>

                        <Form.Group className="mb-3">
                            <Form.Label className="fw-bold">3. 备注信息</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={3}
                                value={newDescription}
                                onChange={(e) => setNewDescription(e.target.value)}
                                placeholder="输入关于此状态的备注..."
                            />
                        </Form.Group>

                        <Alert variant="warning" className="small py-2">
                            注意：此操作将在数据库中创建一个<strong>新物品</strong>记录。
                            它将继承基础产品的图号、名称、规格和图片信息，但拥有独立的库存数量（初始为 0）。
                        </Alert>
                    </>
                )}
            </Modal.Body>
            <Modal.Footer>
                <Button variant="secondary" onClick={handleClose}>
                    取消
                </Button>
                <Button 
                    variant="primary" 
                    onClick={handleSubmit} 
                    disabled={submitting || !selectedBaseItem}
                >
                    {submitting ? <><Spinner size="sm" /> 处理中...</> : '确认创建'}
                </Button>
            </Modal.Footer>
        </Modal>
    );
}
