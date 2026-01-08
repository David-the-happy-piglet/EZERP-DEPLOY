import React, { useState, useEffect, ChangeEvent } from 'react';
import { Modal, Button, Table, Form, Alert, Spinner, Row, Col } from 'react-bootstrap';
import { inventoryRecordService } from '../services/api';

// --- Types ---
export interface InventoryRecord {
    _id: string;
    items: Array<{
        itemId: string;
        quantity: number;
    }>;
    type: 'in' | 'out';
    byUser: string;
    QChecked: boolean;
    QCheckedBy?: string;
    QCheckedAt?: string;
    signed: boolean;
    signedBy?: string;
    description?: string;
    QCDescription?: string;
    orderId?: string;
    filePath?: string;
    createdAt: string;
}

export interface Item {
    _id: string;
    name: string;
    type: string;
    quantity: number;
    designNumber?: string;
}

interface RejectedItem {
    itemId: string;
    itemName: string;
    designNumber: string;
    originalQuantity: number;
    rejectedQuantity: number;
    reason: string;
}

// --- QC Perform Modal Component ---
interface QCPerformModalProps {
    show: boolean;
    onHide: () => void;
    record: InventoryRecord | null;
    items: Item[];
    currentUser: any;
    onSuccess: () => void;
}

export const QCPerformModal: React.FC<QCPerformModalProps> = ({ 
    show, onHide, record, items, currentUser, onSuccess 
}) => {
    const [rejectedItems, setRejectedItems] = useState<RejectedItem[]>([]);
    const [qcDescription, setQCDescription] = useState('');
    const [qcFile, setQCFile] = useState<File | null>(null);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (show && record) {
            const initialRejected = record.items.map(it => {
                const itemData = items.find(i => i._id === it.itemId);
                return {
                    itemId: it.itemId,
                    itemName: itemData?.name || '未知',
                    designNumber: (itemData as any)?.designNumber || '-',
                    originalQuantity: it.quantity,
                    rejectedQuantity: 0,
                    reason: ''
                };
            });
            setRejectedItems(initialRejected);
            setQCDescription('');
            setQCFile(null);
            setError(null);
        }
    }, [show, record, items]);

    const updateRejectedQuantity = (index: number, quantity: number) => {
        const newRejected = [...rejectedItems];
        newRejected[index] = { 
            ...newRejected[index], 
            rejectedQuantity: Math.min(newRejected[index].originalQuantity, Math.max(0, quantity)) 
        };
        setRejectedItems(newRejected);
    };

    const updateRejectedReason = (index: number, reason: string) => {
        const newRejected = [...rejectedItems];
        newRejected[index] = { ...newRejected[index], reason };
        setRejectedItems(newRejected);
    };

    const handleSubmit = async () => {
        if (!record || !currentUser) return;
        try {
            setIsSubmitting(true);
            setError(null);

            let filePath = '';
            if (qcFile) {
                const uploadRes = await inventoryRecordService.uploadQCReport(record._id, qcFile);
                filePath = (uploadRes.data as { filePath: string }).filePath;
            }

            const acceptedItems = rejectedItems.map(it => ({
                itemId: it.itemId,
                quantity: it.originalQuantity - it.rejectedQuantity
            })).filter(it => it.quantity >= 0);

            const rejectedOnly = rejectedItems.filter(it => it.rejectedQuantity > 0);

            await inventoryRecordService.qcCheck(record._id, {
                qcUser: currentUser.username,
                items: acceptedItems,
                rejectedItems: rejectedOnly,
                description: qcDescription,
                filePath: filePath
            });

            onSuccess();
        } catch (err: any) {
            setError(err.response?.data?.message || '质检提交失败');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Modal show={show} onHide={onHide} size="lg">
            <Modal.Header closeButton>
                <Modal.Title>质检确认 - 记录 {record?._id}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {error && <Alert variant="danger">{error}</Alert>}
                <Alert variant="info">
                    请填写质检不合格的产品件数及原因。合格产品将继续入库流程。
                </Alert>
                <Table striped bordered hover size="sm">
                    <thead>
                        <tr>
                            <th>产品名称</th>
                            <th>图号</th>
                            <th>入库总量</th>
                            <th>不合格数</th>
                            <th>不合格原因</th>
                            <th>实收合格数</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rejectedItems.map((item, index) => (
                            <tr key={index}>
                                <td>{item.itemName}</td>
                                <td>{item.designNumber}</td>
                                <td>{item.originalQuantity}</td>
                                <td>
                                    <Form.Control
                                        type="number"
                                        size="sm"
                                        min="0"
                                        max={item.originalQuantity}
                                        value={item.rejectedQuantity}
                                        onChange={(e) => updateRejectedQuantity(index, parseInt(e.target.value) || 0)}
                                    />
                                </td>
                                <td>
                                    <Form.Control
                                        type="text"
                                        size="sm"
                                        placeholder="输入原因"
                                        value={item.reason}
                                        onChange={(e) => updateRejectedReason(index, e.target.value)}
                                        disabled={item.rejectedQuantity === 0}
                                    />
                                </td>
                                <td className="fw-bold text-success">
                                    {item.originalQuantity - item.rejectedQuantity}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </Table>
                <Form.Group className="mt-3">
                    <Form.Label>质检备注</Form.Label>
                    <Form.Control
                        as="textarea"
                        rows={2}
                        value={qcDescription}
                        onChange={(e) => setQCDescription(e.target.value)}
                        placeholder="可选填"
                    />
                </Form.Group>
                <Form.Group className="mt-3">
                    <Form.Label>上传检验报告 (PDF/图片)</Form.Label>
                    <Form.Control
                        type="file"
                        onChange={(e: ChangeEvent<HTMLInputElement>) => setQCFile(e.target.files?.[0] || null)}
                        accept=".pdf,image/*"
                    />
                </Form.Group>
            </Modal.Body>
            <Modal.Footer>
                <Button variant="secondary" onClick={onHide}>取消</Button>
                <Button variant="primary" onClick={handleSubmit} disabled={isSubmitting}>
                    {isSubmitting ? <Spinner animation="border" size="sm" /> : '完成质检'}
                </Button>
            </Modal.Footer>
        </Modal>
    );
};

// --- QC Details Modal Component ---
interface QCDetailsModalProps {
    show: boolean;
    onHide: () => void;
    record: InventoryRecord | null;
    items: Item[];
}

export const QCDetailsModal: React.FC<QCDetailsModalProps> = ({ show, onHide, record, items }) => {
    return (
        <Modal show={show} onHide={onHide} size="lg">
            <Modal.Header closeButton>
                <Modal.Title>质检详情 - 记录 {record?._id}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {record && (
                    <>
                        <Row className="mb-4">
                            <Col md={6}>
                                <p><strong>质检人：</strong>{record.QCheckedBy}</p>
                            </Col>
                            <Col md={6}>
                                <p><strong>质检时间：</strong>{record.QCheckedAt ? new Date(record.QCheckedAt).toLocaleString() : '-'}</p>
                            </Col>
                        </Row>
                        
                        <h5>实收合格物品清单</h5>
                        <Table striped bordered hover size="sm">
                            <thead>
                                <tr>
                                    <th>图号</th>
                                    <th>产品名称</th>
                                    <th>合格数量</th>
                                </tr>
                            </thead>
                            <tbody>
                                {record.items.map((item, index) => {
                                    const itemData = items.find(i => i._id === item.itemId);
                                    return (
                                        <tr key={index}>
                                            <td>{itemData?.designNumber || '-'}</td>
                                            <td>{itemData?.name || '未知'}</td>
                                            <td>{item.quantity}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </Table>

                        {record.QCDescription && (
                            <div className="mt-3">
                                <h6>质检备注</h6>
                                <p className="p-2 bg-light border rounded">{record.QCDescription}</p>
                            </div>
                        )}

                        {record.filePath && (
                            <div className="mt-4">
                                <h5>质检报告</h5>
                                <a 
                                    href={record.filePath.startsWith('http') ? record.filePath : `/files/${record.filePath}`} 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="btn btn-primary"
                                >
                                    📄 查看/下载质检报告
                                </a>
                            </div>
                        )}
                    </>
                )}
            </Modal.Body>
            <Modal.Footer>
                <Button variant="secondary" onClick={onHide}>关闭</Button>
            </Modal.Footer>
        </Modal>
    );
};

