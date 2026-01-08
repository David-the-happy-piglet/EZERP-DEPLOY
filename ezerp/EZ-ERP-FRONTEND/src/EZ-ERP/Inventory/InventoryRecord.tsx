import { useState, useEffect } from 'react';
import { Card, Button, Table, Badge, Alert, Spinner, Container, Row, Col } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { inventoryRecordService, itemService } from '../services/api';
import { Role } from '../utils/roles';
import { QCPerformModal, QCDetailsModal } from './QCModals';
import type { InventoryRecord as InvRecord, Item } from './QCModals';

interface InventoryRecordProps {
    onBack: () => void;
}

export default function InventoryRecord({ onBack }: InventoryRecordProps) {
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [records, setRecords] = useState<InvRecord[]>([]);
    const [items, setItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [signingRecord, setSigningRecord] = useState<string | null>(null);

    // QC states
    const [showQCModal, setShowQCModal] = useState(false);
    const [selectedQCRecord, setSelectedQCRecord] = useState<InvRecord | null>(null);

    // View QC states
    const [showViewQCModal, setShowViewQCModal] = useState(false);
    const [selectedViewRecord, setSelectedViewRecord] = useState<InvRecord | null>(null);

    useEffect(() => {
        fetchRecords();
        fetchItems();
    }, []);

    const fetchRecords = async () => {
        try {
            setLoading(true);
            const response = await inventoryRecordService.getAll();
            // Backend returns wrapped response: { success: true, data: [...] }
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const responseData = response.data as any;
            const allRecords = (responseData.data as InvRecord[]) || [];

            // Sort by creation date (newest first)
            allRecords.sort((a: InvRecord, b: InvRecord) => 
                new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );

            setRecords(allRecords);
        } catch (err: any) {
            console.error('Failed to fetch inventory records:', err);
            setError('加载库存记录失败');
        } finally {
            setLoading(false);
        }
    };

    const fetchItems = async () => {
        try {
            const response = await itemService.getAll();
            setItems((response.data as Item[]) || []);
        } catch (err: any) {
            console.error('Failed to fetch items:', err);
        }
    };

    const handleSignRecord = async (recordId: string) => {
        if (!currentUser || !currentUser.username) {
            setError('用户信息不可用');
            return;
        }

        try {
            setSigningRecord(recordId);
            
            // Use the sign endpoint which handles inventory updates in the backend
            await inventoryRecordService.sign(recordId, currentUser.username);

            // Refresh records and items
            await fetchRecords();
            await fetchItems();
            
        } catch (err: any) {
            console.error('Failed to sign record:', err);
            setError(err.response?.data?.message || '确认记录失败，请重试');
        } finally {
            setSigningRecord(null);
        }
    };

    const handleOpenQCModal = (record: InvRecord) => {
        setSelectedQCRecord(record);
        setShowQCModal(true);
    };

    const handleOpenViewQCModal = (record: InvRecord) => {
        setSelectedViewRecord(record);
        setShowViewQCModal(true);
    };

    const handleQCSuccess = async () => {
            setShowQCModal(false);
            await fetchRecords();
        // Option: Show alert if there were rejections
    };

    const getTypeBadge = (type: 'in' | 'out') => {
        return type === 'in' 
            ? <Badge bg="success">入库</Badge>
            : <Badge bg="warning">出库</Badge>;
    };

    const canSign = currentUser && [Role.ADMIN, Role.INVENTORY].includes(currentUser.role);
    const isQC = currentUser && currentUser.role === Role.QC;

    if (loading) {
        return (
            <Container className="mt-4">
                <Card>
                    <Card.Body className="text-center">
                        <Spinner animation="border" />
                        <p className="mt-2">加载中...</p>
                    </Card.Body>
                </Card>
            </Container>
        );
    }

    return (
        <Container className="mt-4">
            <Card>
                <Card.Header className="d-flex justify-content-between align-items-center">
                    <h3 className="mb-0">📋 库存记录</h3>
                    <div>
                        <Button variant="outline-secondary" onClick={fetchRecords} className="me-2">
                            刷新
                        </Button>
                        <Button variant="outline-secondary" onClick={onBack}>
                            返回
                        </Button>
                    </div>
                </Card.Header>
                <Card.Body>
                    {error && <Alert variant="danger">{error}</Alert>}

                    {records.length === 0 ? (
                        <Alert variant="info">没有找到库存记录</Alert>
                    ) : (
                        <Table striped bordered hover responsive>
                            <thead>
                                <tr>
                                    <th>类型</th>
                                    <th>操作人</th>
                                    <th>物品详情</th>
                                    <th>质检状态</th>
                                    <th>库管确认</th>
                                    <th>创建时间</th>
                                    <th>备注</th>
                                    {(canSign || isQC) && <th>操作</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {records.map((record) => (
                                    <tr key={record._id}>
                                        <td>{getTypeBadge(record.type)}</td>
                                        <td>{record.byUser}</td>
                                        <td>
                                            <div>
                                                {record.items.map((item, index) => {
                                                    const itemData = items.find(i => i._id === item.itemId);
                                                    return (
                                                    <div key={index} className="small">
                                                            <strong>{itemData?.designNumber ? `[${itemData.designNumber}] ` : ''}{itemData?.name || '未知物品'}</strong>
                                                        <span className="text-muted"> x {item.quantity}</span>
                                                    </div>
                                                    );
                                                })}
                                            </div>
                                        </td>
                                        <td>
                                            {record.type === 'in' ? (
                                                record.QChecked ? (
                                                    <div className="d-flex flex-column gap-1">
                                                    <Badge bg="success">已质检 ({record.QCheckedBy})</Badge>
                                                        <Button 
                                                            variant="link" 
                                                            size="sm" 
                                                            className="p-0 text-decoration-none" 
                                                            onClick={() => handleOpenViewQCModal(record)}
                                                        >
                                                            查看详情
                                                        </Button>
                                                    </div>
                                                ) : (
                                                    <Badge bg="secondary">待质检</Badge>
                                                )
                                            ) : (
                                                <span className="text-muted">无需质检</span>
                                            )}
                                        </td>
                                        <td>
                                            {record.signed ? (
                                                <Badge bg="success">已确认 ({record.signedBy})</Badge>
                                            ) : (
                                                <Badge bg="secondary">待确认</Badge>
                                            )}
                                        </td>
                                        <td>
                                            {new Date(record.createdAt).toLocaleString()}
                                        </td>
                                        <td>
                                            {record.description || '-'}
                                        </td>
                                        {(canSign || isQC) && (
                                            <td>
                                                <div className="d-flex gap-1 flex-column">
                                                    {isQC && record.type === 'in' && !record.QChecked && (
                                                        <Button
                                                            variant="primary"
                                                            size="sm"
                                                            onClick={() => handleOpenQCModal(record)}
                                                        >
                                                            质检确认
                                                        </Button>
                                                    )}

                                                    {canSign && !record.signed && (
                                                    <Button
                                                        variant="success"
                                                        size="sm"
                                                        onClick={() => handleSignRecord(record._id)}
                                                            disabled={signingRecord === record._id || (record.type === 'in' && !record.QChecked)}
                                                            title={record.type === 'in' && !record.QChecked ? '必须先经过质检' : ''}
                                                    >
                                                        {signingRecord === record._id ? (
                                                            <>
                                                                <Spinner animation="border" size="sm" className="me-1" />
                                                                    处理中...
                                                            </>
                                                        ) : (
                                                                '确认'
                                                        )}
                                                    </Button>
                                                )}
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    )}

                    {/* QC Modals */}
                    <QCPerformModal 
                        show={showQCModal} 
                        onHide={() => setShowQCModal(false)}
                        record={selectedQCRecord}
                        items={items}
                        currentUser={currentUser}
                        onSuccess={handleQCSuccess}
                    />

                    <QCDetailsModal 
                        show={showViewQCModal}
                        onHide={() => setShowViewQCModal(false)}
                        record={selectedViewRecord}
                        items={items}
                    />

                    {/* Summary */}
                    <Row className="mt-4">
                        <Col md={6}>
                            <Card className="bg-light">
                                <Card.Body>
                                    <h6 className="text-muted mb-2">权限说明：</h6>
                                    <ul className="mb-0 small text-muted">
                                        <li><strong>所有用户</strong>：可以看到系统内所有库存记录</li>
                                        <li><strong>INVENTORY</strong>：可以确认记录，确认后才会更新实际库存</li>
                                    </ul>
                                </Card.Body>
                            </Card>
                        </Col>
                        <Col md={6}>
                            <Card className="bg-light">
                                <Card.Body>
                                    <h6 className="text-muted mb-2">记录状态：</h6>
                                    <ul className="mb-0 small text-muted">
                                        <li><Badge bg="secondary" className="me-1">待确认</Badge>：记录已创建，等待INVENTORY确认</li>
                                        <li><Badge bg="success" className="me-1">已确认</Badge>：记录已确认，库存已更新</li>
                                    </ul>
                                </Card.Body>
                            </Card>
                        </Col>
                    </Row>
                </Card.Body>
            </Card>
        </Container>
    );
}
