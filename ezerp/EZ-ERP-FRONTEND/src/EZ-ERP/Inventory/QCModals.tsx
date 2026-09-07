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
    SizeQChecked: boolean;
    SizeQCheckedBy?: string;
    SizeQCheckedAt?: string;
    AppearanceQChecked: boolean;
    AppearanceQCheckedBy?: string;
    AppearanceQCheckedAt?: string;
    signed: boolean;
    signedBy?: string;
    financeConfirmed?: boolean;
    financeConfirmedBy?: string;
    financeConfirmedAt?: string;
    financeReviewStatus?: 'pending' | 'changes_requested' | 'resubmitted' | 'confirmed';
    financeOpinion?: string;
    financeOpinionBy?: string;
    financeOpinionAt?: string;
    financeRevisionBy?: string;
    financeRevisionAt?: string;
    producer?: string;
    producerType?: 'employee' | 'supplier' | '';
    description?: string;
    SizeQCDescription?: string;
    AppearanceQCDescription?: string;
    SizeRejectedItems?: Array<{
        itemId: string;
        quantity: number;
        reason: string;
    }>;
    AppearanceRejectedItems?: Array<{
        itemId: string;
        quantity: number;
        reason: string;
    }>;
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
    version?: string;
}

interface RejectedItem {
    itemId: string;
    itemName: string;
    designNumber: string;
    version: string;
    originalQuantity: number;
    rejectedQuantity: number;
    reason: string;
}

const normalizeVersion = (value?: string) => {
    const match = String(value || 'V1').trim().match(/^v?\s*(\d+)$/i);
    return `V${Math.max(1, match ? parseInt(match[1], 10) : 1)}`;
};

// --- Size QC Perform Modal Component ---
interface SizeQCPerformModalProps {
    show: boolean;
    onHide: () => void;
    record: InventoryRecord | null;
    items: Item[];
    currentUser: any;
    onSuccess: () => void;
}

export const SizeQCPerformModal: React.FC<SizeQCPerformModalProps> = ({ 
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
                    version: normalizeVersion(itemData?.version),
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

            await inventoryRecordService.sizeQCCheck(record._id, {
                qcUser: currentUser.username,
                items: acceptedItems,
                rejectedItems: rejectedOnly,
                description: qcDescription,
                filePath: filePath
            });

            onSuccess();
        } catch (err: any) {
            setError(err.response?.data?.message || '尺寸质检提交失败');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Modal show={show} onHide={onHide} size="lg">
            <Modal.Header closeButton>
                <Modal.Title>尺寸质检确认 - 记录 {record?._id}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {error && <Alert variant="danger">{error}</Alert>}
                <Alert variant="info">
                    请填写尺寸不合格的产品件数及原因。合格产品将继续入库流程。
                </Alert>
                <Table striped bordered hover size="sm">
                    <thead>
                        <tr>
                            <th>产品名称</th>
                            <th>图号</th>
                            <th>版本</th>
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
                                <td>{item.version}</td>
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
                    <Form.Label>尺寸质检备注</Form.Label>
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
                    {isSubmitting ? <Spinner animation="border" size="sm" /> : '完成尺寸质检'}
                </Button>
            </Modal.Footer>
        </Modal>
    );
};

// --- Appearance QC Perform Modal Component ---
interface AppearanceQCPerformModalProps {
    show: boolean;
    onHide: () => void;
    record: InventoryRecord | null;
    items: Item[];
    currentUser: any;
    onSuccess: () => void;
}

export const AppearanceQCPerformModal: React.FC<AppearanceQCPerformModalProps> = ({ 
    show, onHide, record, items, currentUser, onSuccess 
}) => {
    const [rejectedItems, setRejectedItems] = useState<RejectedItem[]>([]);
    const [qcDescription, setQCDescription] = useState('');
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
                    version: normalizeVersion(itemData?.version),
                    originalQuantity: it.quantity,
                    rejectedQuantity: 0,
                    reason: ''
                };
            });
            setRejectedItems(initialRejected);
            setQCDescription('');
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

            const acceptedItems = rejectedItems.map(it => ({
                itemId: it.itemId,
                quantity: it.originalQuantity - it.rejectedQuantity
            })).filter(it => it.quantity >= 0);

            const rejectedOnly = rejectedItems.filter(it => it.rejectedQuantity > 0);

            await inventoryRecordService.appearanceQCCheck(record._id, {
                qcUser: currentUser.username,
                items: acceptedItems,
                rejectedItems: rejectedOnly,
                description: qcDescription
            });

            onSuccess();
        } catch (err: any) {
            setError(err.response?.data?.message || '外观质检提交失败');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Modal show={show} onHide={onHide} size="lg">
            <Modal.Header closeButton>
                <Modal.Title>外观质检确认 - 记录 {record?._id}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {error && <Alert variant="danger">{error}</Alert>}
                <Alert variant="info">
                    请填写外观不合格的产品件数及原因。合格产品将继续入库流程。
                </Alert>
                <Table striped bordered hover size="sm">
                    <thead>
                        <tr>
                            <th>产品名称</th>
                            <th>图号</th>
                            <th>版本</th>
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
                                <td>{item.version}</td>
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
                    <Form.Label>外观质检备注</Form.Label>
                    <Form.Control
                        as="textarea"
                        rows={2}
                        value={qcDescription}
                        onChange={(e) => setQCDescription(e.target.value)}
                        placeholder="可选填"
                    />
                </Form.Group>
            </Modal.Body>
            <Modal.Footer>
                <Button variant="secondary" onClick={onHide}>取消</Button>
                <Button variant="primary" onClick={handleSubmit} disabled={isSubmitting}>
                    {isSubmitting ? <Spinner animation="border" size="sm" /> : '完成外观质检'}
                </Button>
            </Modal.Footer>
        </Modal>
    );
};

// --- Size QC Details Modal Component ---
interface SizeQCDetailsModalProps {
    show: boolean;
    onHide: () => void;
    record: InventoryRecord | null;
    items: Item[];
}

export const SizeQCDetailsModal: React.FC<SizeQCDetailsModalProps> = ({ show, onHide, record, items }) => {
    return (
        <Modal show={show} onHide={onHide} size="lg">
            <Modal.Header closeButton>
                <Modal.Title>尺寸质检详情 - 记录 {record?._id}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {record && (
                    <>
                        <Row className="mb-4">
                            <Col md={4}>
                                <p><strong>入库申请人：</strong>{record.byUser}</p>
                            </Col>
                            <Col md={4}>
                                <p><strong>尺寸质检人：</strong>{record.SizeQCheckedBy}</p>
                            </Col>
                            <Col md={4}>
                                <p><strong>质检时间：</strong>{record.SizeQCheckedAt ? new Date(record.SizeQCheckedAt).toLocaleString() : '-'}</p>
                            </Col>
                        </Row>
                        
                        <h5>尺寸质检物品清单</h5>
                        <Table striped bordered hover size="sm">
                            <thead>
                                <tr>
                                    <th>图号</th>
                                    <th>版本</th>
                                    <th>产品名称</th>
                                    <th>提交数量</th>
                                    <th>合格数量</th>
                                    <th>不合格数</th>
                                    <th>合格率</th>
                                </tr>
                            </thead>
                            <tbody>
                                {record.items.map((item: { itemId: string; quantity: number }, index: number) => {
                                    const itemData = items.find((i: Item) => i._id === item.itemId);
                                    const sizeRejectedQty = record.SizeRejectedItems?.find((r: any) => r.itemId === item.itemId)?.quantity || 0;
                                    const appearanceRejectedQty = record.AppearanceRejectedItems?.find((r: any) => r.itemId === item.itemId)?.quantity || 0;
                                    
                                    // The quantity that passed Size QC is (final items + appearance rejected)
                                    const passedSizeQC = item.quantity + appearanceRejectedQty;
                                    const originalSubmittedQty = passedSizeQC + sizeRejectedQty;
                                    const passRate = originalSubmittedQty > 0 ? ((passedSizeQC / originalSubmittedQty) * 100).toFixed(1) : '0.0';
                                    
                                    return (
                                        <tr key={index}>
                                            <td>{itemData?.designNumber || '-'}</td>
                                            <td>{normalizeVersion(itemData?.version)}</td>
                                            <td>{itemData?.name || '未知'}</td>
                                            <td>{originalSubmittedQty}</td>
                                            <td className="text-success fw-bold">{passedSizeQC}</td>
                                            <td className={sizeRejectedQty > 0 ? "text-danger" : ""}>{sizeRejectedQty}</td>
                                            <td>{passRate}%</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </Table>

                        {record.SizeQCDescription && (
                            <div className="mt-3">
                                <h6>尺寸质检备注</h6>
                                <p className="p-2 bg-light border rounded">{record.SizeQCDescription}</p>
                            </div>
                        )}

                        {record.filePath && (
                            <div className="mt-4">
                                <h5>尺寸检验报告</h5>
                                <a 
                                    href={record.filePath.startsWith('http') ? record.filePath : `/files/${record.filePath}`} 
                                    target="_blank" 
                                    rel="noopener noreferrer"
                                    className="btn btn-primary"
                                >
                                    📄 查看/下载尺寸检验报告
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

// --- Appearance QC Details Modal Component ---
interface AppearanceQCDetailsModalProps {
    show: boolean;
    onHide: () => void;
    record: InventoryRecord | null;
    items: Item[];
}

export const AppearanceQCDetailsModal: React.FC<AppearanceQCDetailsModalProps> = ({ show, onHide, record, items }) => {
    return (
        <Modal show={show} onHide={onHide} size="lg">
            <Modal.Header closeButton>
                <Modal.Title>外观质检详情 - 记录 {record?._id}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {record && (
                    <>
                        <Row className="mb-4">
                            <Col md={4}>
                                <p><strong>入库申请人：</strong>{record.byUser}</p>
                            </Col>
                            <Col md={4}>
                                <p><strong>外观质检人：</strong>{record.AppearanceQCheckedBy}</p>
                            </Col>
                            <Col md={4}>
                                <p><strong>质检时间：</strong>{record.AppearanceQCheckedAt ? new Date(record.AppearanceQCheckedAt).toLocaleString() : '-'}</p>
                            </Col>
                        </Row>
                        
                        <h5>外观质检物品清单</h5>
                        <Table striped bordered hover size="sm">
                            <thead>
                                <tr>
                                    <th>图号</th>
                                    <th>版本</th>
                                    <th>产品名称</th>
                                    <th>提交数量</th>
                                    <th>合格数量</th>
                                    <th>不合格数</th>
                                    <th>合格率</th>
                                </tr>
                            </thead>
                            <tbody>
                                {record.items.map((item: { itemId: string; quantity: number }, index: number) => {
                                    const itemData = items.find((i: Item) => i._id === item.itemId);
                                    const appearanceRejectedQty = record.AppearanceRejectedItems?.find((r: any) => r.itemId === item.itemId)?.quantity || 0;
                                    const sizeRejectedQty = record.SizeRejectedItems?.find((r: any) => r.itemId === item.itemId)?.quantity || 0;
                                    
                                    // The original submitted quantity is the sum of qualified quantity and all rejections
                                    const originalSubmittedQty = item.quantity + appearanceRejectedQty + sizeRejectedQty;
                                    const passRate = originalSubmittedQty > 0 ? ((item.quantity / originalSubmittedQty) * 100).toFixed(1) : '0.0';
                                    
                                    return (
                                        <tr key={index}>
                                            <td>{itemData?.designNumber || '-'}</td>
                                            <td>{normalizeVersion(itemData?.version)}</td>
                                            <td>{itemData?.name || '未知'}</td>
                                            <td>{originalSubmittedQty}</td>
                                            <td className="text-success fw-bold">{item.quantity}</td>
                                            <td className={appearanceRejectedQty > 0 ? "text-danger" : ""}>{appearanceRejectedQty}</td>
                                            <td>{passRate}%</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </Table>

                        {record.AppearanceQCDescription && (
                            <div className="mt-3">
                                <h6>外观质检备注</h6>
                                <p className="p-2 bg-light border rounded">{record.AppearanceQCDescription}</p>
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
