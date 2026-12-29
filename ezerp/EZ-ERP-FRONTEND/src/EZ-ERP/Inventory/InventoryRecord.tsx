import { Link } from 'react-router-dom';
import { normalizeVersion } from '../utils/productVersion';
import { useState, useEffect, useCallback, ChangeEvent } from 'react';
import { Card, Button, Table, Badge, Alert, Spinner, Container, Row, Col, Modal, Form } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { inventoryRecordService, itemService } from '../services/api';
import { Role } from '../utils/roles';
import { SizeQCPerformModal, SizeQCDetailsModal, AppearanceQCPerformModal, AppearanceQCDetailsModal } from './QCModals';
import type { InventoryRecord as InvRecord, Item } from './QCModals';

interface InventoryRecordProps {
    recordId?: string;
    onBack: () => void;
}

interface InventoryRecordPageResponse {
    data: InvRecord[];
    pagination: {
        currentPage: number;
        totalPages: number;
        totalRecords: number;
    };
}

const PAGE_SIZE = 30;

const getFinanceReviewStatus = (record?: InvRecord | null) => {
    if (!record) return 'pending';
    if (record.financeConfirmed) return 'confirmed';
    if (record.financeReviewStatus) return record.financeReviewStatus;
    return record.financeOpinion ? 'changes_requested' : 'pending';
};

export default function InventoryRecord({ onBack, recordId }: InventoryRecordProps) {
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [records, setRecords] = useState<InvRecord[]>([]);
    const [items, setItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [signingRecord, setSigningRecord] = useState<string | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalRecords, setTotalRecords] = useState(0);

    // QC states
    const [showSizeQCModal, setShowSizeQCModal] = useState(false);
    const [showAppearanceQCModal, setShowAppearanceQCModal] = useState(false);
    const [selectedQCRecord, setSelectedQCRecord] = useState<InvRecord | null>(null);

    // View QC states
    const [showViewSizeQCModal, setShowViewSizeQCModal] = useState(false);
    const [showViewAppearanceQCModal, setShowViewAppearanceQCModal] = useState(false);
    const [selectedViewRecord, setSelectedViewRecord] = useState<InvRecord | null>(null);

    // Edit/Delete states
    const [showEditModal, setShowEditModal] = useState(false);
    const [editingRecord, setEditingRecord] = useState<InvRecord | null>(null);
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
    const [showFinanceReviewModal, setShowFinanceReviewModal] = useState(false);
    const [selectedFinanceRecord, setSelectedFinanceRecord] = useState<InvRecord | null>(null);
    const [financeOpinion, setFinanceOpinion] = useState('');
    const [financeReviewLoading, setFinanceReviewLoading] = useState(false);
    const [financeReviewError, setFinanceReviewError] = useState<string | null>(null);

    const fetchRecords = useCallback(async (page = 1) => {
        try {
            setLoading(true);
            setError(null);
            if (recordId) {
                const { data } = await inventoryRecordService.getById(encodeURIComponent(recordId));
                const record = (data as { data: InvRecord }).data;
                setRecords(record ? [record] : []);
                setTotalRecords(record ? 1 : 0);
                return;
            }
            const response = await inventoryRecordService.getPaginated(page, PAGE_SIZE);
            // Backend returns: { success: true, data: [...], pagination: {...} }
            const responseData = response.data as InventoryRecordPageResponse;
            const pageRecords = (responseData.data as InvRecord[]) || [];
            const pagination = responseData.pagination || {};

            setRecords(pageRecords);
            setCurrentPage(pagination.currentPage || page);
            setTotalPages(Math.max(1, pagination.totalPages || 1));
            setTotalRecords(pagination.totalRecords || 0);
        } catch (err: any) {
            console.error('Failed to fetch inventory records:', err);
            if (recordId) setRecords([]);
            setError(recordId ? '无法读取该单据，请确认记录仍存在或查看全部记录。' : '加载库存记录失败');
        } finally {
            setLoading(false);
        }
    }, [recordId]);

    const fetchItems = useCallback(async () => {
        try {
            const response = await itemService.getLookup();
            setItems((response.data as Item[]) || []);
        } catch (err: any) {
            console.error('Failed to fetch items:', err);
        }
    }, []);

    useEffect(() => {
        void fetchRecords();
        void fetchItems();
    }, [fetchRecords, fetchItems]);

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
            await fetchRecords(currentPage);
            await fetchItems();
            
        } catch (err: any) {
            console.error('Failed to sign record:', err);
            setError(err.response?.data?.message || '确认记录失败，请重试');
        } finally {
            setSigningRecord(null);
        }
    };

    const handleOpenFinanceReview = (record: InvRecord) => {
        setSelectedFinanceRecord(record);
        setFinanceOpinion(record.financeOpinion || '');
        setFinanceReviewError(null);
        setShowFinanceReviewModal(true);
    };

    const handleFinanceConfirm = async () => {
        if (!selectedFinanceRecord) return;
        if (!currentUser || !currentUser.username) {
            setError('用户信息不可用');
            return;
        }
        try {
            setFinanceReviewLoading(true);
            await inventoryRecordService.financeConfirm(selectedFinanceRecord._id);
            setShowFinanceReviewModal(false);
            setSelectedFinanceRecord(null);
            await fetchRecords(currentPage);
        } catch (err: any) {
            console.error('Failed to finance confirm record:', err);
            setFinanceReviewError(err.response?.data?.message || '财务确认失败，请重试');
        } finally {
            setFinanceReviewLoading(false);
        }
    };

    const handleSubmitFinanceOpinion = async () => {
        if (!selectedFinanceRecord) return;
        if (!financeOpinion.trim()) {
            setFinanceReviewError('无法确认时请填写财务意见');
            return;
        }
        try {
            setFinanceReviewLoading(true);
            await inventoryRecordService.submitFinanceOpinion(selectedFinanceRecord._id, financeOpinion.trim());
            setShowFinanceReviewModal(false);
            setSelectedFinanceRecord(null);
            await fetchRecords(currentPage);
        } catch (err: any) {
            console.error('Failed to submit finance opinion:', err);
            setFinanceReviewError(err.response?.data?.message || '提交财务意见失败，请重试');
        } finally {
            setFinanceReviewLoading(false);
        }
    };

    const handleOpenSizeQCModal = (record: InvRecord) => {
        setSelectedQCRecord(record);
        setShowSizeQCModal(true);
    };

    const handleOpenAppearanceQCModal = (record: InvRecord) => {
        setSelectedQCRecord(record);
        setShowAppearanceQCModal(true);
    };

    const handleEditRecord = (record: InvRecord) => {
        setEditingRecord(record);
        setShowEditModal(true);
    };

    const handleDeleteClick = (recordId: string) => {
        setDeletingRecordId(recordId);
        setShowDeleteConfirm(true);
    };

    const handleConfirmDelete = async () => {
        if (!deletingRecordId) return;
        try {
            await inventoryRecordService.delete(deletingRecordId);
            const nextPage = records.length === 1 && currentPage > 1 ? currentPage - 1 : currentPage;
            await fetchRecords(nextPage);
            setShowDeleteConfirm(false);
            setDeletingRecordId(null);
        } catch (err: any) {
            console.error('Failed to delete record:', err);
            setError('删除记录失败');
        }
    };

    const handleEditSuccess = async () => {
        setShowEditModal(false);
        setEditingRecord(null);
        await Promise.all([fetchRecords(currentPage), fetchItems()]);
    };

    const isNoQCRequired = (record: InvRecord) => {
        if (!record.items || record.items.length === 0) return false;
        return record.items.every((ri: any) => {
            const itemData = items.find((i: Item) => i._id === ri.itemId);
            return itemData?.type === 'DEFECTIVE_PRODUCT' || itemData?.type === 'CUTTING_SEMI_PRODUCT' || itemData?.type === 'MATERIAL' || itemData?.type === 'OTHER';
        });
    };

    const getItemTypeBadge = (type: string) => {
        switch (type) {
            case 'PRODUCT':
                return <Badge bg="success" className="ms-1">成品</Badge>;
            case 'MATERIAL':
                return <Badge bg="primary" className="ms-1">原料</Badge>;
            case 'SEMI_PRODUCT':
                return <Badge bg="warning" className="ms-1">机加工半成品</Badge>;
            case 'CUTTING_SEMI_PRODUCT':
                return <Badge bg="info" className="ms-1">线切割半成品</Badge>;
            case 'DEFECTIVE_PRODUCT':
                return <Badge bg="danger" className="ms-1">不合格品</Badge>;
            case 'RESERVED_PRODUCT':
                return <Badge bg="info" className="ms-1">备品</Badge>;
            default:
                return <Badge bg="secondary" className="ms-1">{type}</Badge>;
        }
    };

    const handleQCSuccess = async () => {
        setShowSizeQCModal(false);
        setShowAppearanceQCModal(false);
        await fetchRecords(currentPage);
        // Option: Show alert if there were rejections
    };

    const getTypeBadge = (type: 'in' | 'out') => {
        return type === 'in' 
            ? <Badge bg="success">入库</Badge>
            : <Badge bg="warning">出库</Badge>;
    };

    const canSign = currentUser && [Role.ADMIN, Role.INVENTORY].includes(currentUser.role);
    const canFinanceConfirm = currentUser && [Role.ADMIN, Role.FINANCE].includes(currentUser.role);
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
                    <h3 className="mb-0">出入库与审核记录</h3>
                    <div>
                        <Button variant="outline-secondary" onClick={() => fetchRecords(currentPage)} className="me-2">
                            刷新
                        </Button>
                        <Button variant="outline-secondary" onClick={onBack}>
                            返回
                        </Button>
                    </div>
                </Card.Header>
                <Card.Body>
                    {error && <Alert variant="danger">{error}</Alert>}

                    {recordId && <div className="erp-filter">
                        <span className="text-break">单据 {recordId}</span>
                        <Link to="?view=records" replace>查看全部记录</Link>
                    </div>}
                    {records.length === 0 ? (
                        <Alert variant="info">没有找到库存记录</Alert>
                    ) : (
                        <Table hover responsive className="erp-records">
                            <thead>
                                <tr>
                                    <th>类型</th>
                                    <th>操作人</th>
                                    <th>物品详情</th>
                                    <th>生产者</th>
                                    <th>质检状态</th>
                                    <th>库管确认</th>
                                    <th>财务确认</th>
                                    <th>财务意见</th>
                                    <th>入库/出库时间</th>
                                    <th>备注</th>
                                    <th>操作</th>
                                </tr>
                            </thead>
                            <tbody>
                                {records.map((record: InvRecord) => {
                                    const financeReviewStatus = getFinanceReviewStatus(record);
                                    const isFinanceCorrection = record.type === 'in'
                                        && !record.financeConfirmed
                                        && ['changes_requested', 'resubmitted'].includes(financeReviewStatus);
                                    const canEditDraft = !record.SizeQChecked
                                        && !record.AppearanceQChecked
                                        && !record.signed
                                        && currentUser?.username === record.byUser;
                                    const canEditFinanceCorrection = isFinanceCorrection
                                        && (
                                            currentUser?.username === record.byUser
                                            || [Role.INVENTORY, Role.ADMIN].includes(currentUser?.role)
                                        );
                                    const canEditRecord = canEditDraft || canEditFinanceCorrection;
                                    return (
                                    <tr key={record._id}>
                                        <td data-label="类型">{getTypeBadge(record.type)}</td>
                                        <td data-label="操作人">{record.byUser}</td>
                                        <td data-label="物品详情">
                                            <div>
                                                {record.items.map((item: any, index: number) => {
                                                    const itemData = items.find((i: Item) => i._id === item.itemId);
                                                    return (
                                                    <div key={index} className="small mb-1">
                                                            <strong>{itemData?.designNumber ? `[${itemData.designNumber} ${normalizeVersion(itemData.version)}] ` : ''}{itemData?.name || '未知物品'}</strong>
                                                            {itemData && getItemTypeBadge(itemData.type)}
                                                        <span className="text-muted d-block">数量: {item.quantity}</span>
                                                    </div>
                                                    );
                                                })}
                                            </div>
                                        </td>
                                        <td data-label="生产者">{record.producer || '-'}</td>
                                        <td data-label="质检状态">
                                            {record.type === 'in' ? (
                                                isNoQCRequired(record) ? (
                                                    <Badge bg="info">无需质检入库</Badge>
                                                ) : (
                                                    <div className="d-flex flex-column gap-2">
                                                        <div>
                                                            <small className="d-block text-muted">尺寸质检:</small>
                                                            {record.SizeQChecked ? (
                                                                <div className="d-flex align-items-center gap-1">
                                                                    <Badge bg="success">已通过 ({record.SizeQCheckedBy})</Badge>
                                                                    <Button 
                                                                        variant="link" 
                                                                        size="sm" 
                                                                        className="p-0 text-decoration-none x-small" 
                                                                        onClick={() => { setSelectedViewRecord(record); setShowViewSizeQCModal(true); }}
                                                                    >
                                                                        详情
                                                                    </Button>
                                                                </div>
                                                            ) : (
                                                                <Badge bg="secondary">待质检</Badge>
                                                            )}
                                                        </div>
                                                        <div>
                                                            <small className="d-block text-muted">外观质检:</small>
                                                            {record.AppearanceQChecked ? (
                                                                <div className="d-flex align-items-center gap-1">
                                                                    <Badge bg="success">已通过 ({record.AppearanceQCheckedBy})</Badge>
                                                                    <Button 
                                                                        variant="link" 
                                                                        size="sm" 
                                                                        className="p-0 text-decoration-none x-small" 
                                                                        onClick={() => { setSelectedViewRecord(record); setShowViewAppearanceQCModal(true); }}
                                                                    >
                                                                        详情
                                                                    </Button>
                                                                </div>
                                                            ) : (
                                                                <Badge bg="secondary">待质检</Badge>
                                                            )}
                                                        </div>
                                                    </div>
                                                )
                                            ) : (
                                                <span className="text-muted">无需质检</span>
                                            )}
                                        </td>
                                        <td data-label="库管确认">
                                            {record.signed ? (
                                                <Badge bg="success">已确认 ({record.signedBy})</Badge>
                                            ) : (
                                                <Badge bg="secondary">待确认</Badge>
                                            )}
                                        </td>
                                        <td data-label="财务确认">
                                            {record.financeConfirmed ? (
                                                <Badge bg="success">已确认 ({record.financeConfirmedBy})</Badge>
                                            ) : (
                                                <div className="d-flex flex-column gap-1">
                                                    {financeReviewStatus === 'changes_requested' ? (
                                                        <Badge bg="danger">需修改</Badge>
                                                    ) : financeReviewStatus === 'resubmitted' ? (
                                                        <Badge bg="warning" text="dark">待复核</Badge>
                                                    ) : (
                                                        <Badge bg="secondary">待确认</Badge>
                                                    )}
                                                    {canFinanceConfirm && record.type === 'in' && (
                                                        <Button size="sm" variant="outline-primary" onClick={() => handleOpenFinanceReview(record)}>
                                                            财务审核
                                                        </Button>
                                                    )}
                                                </div>
                                            )}
                                        </td>
                                        <td data-label="财务意见" style={{ minWidth: '180px', maxWidth: '280px' }}>
                                            {record.financeOpinion ? (
                                                <div className="small">
                                                    <div className="text-wrap">{record.financeOpinion}</div>
                                                    <div className="text-muted mt-1">
                                                        {record.financeOpinionBy || '财务'}
                                                        {record.financeOpinionAt
                                                            ? ` · ${new Date(record.financeOpinionAt).toLocaleDateString()}`
                                                            : ''}
                                                    </div>
                                                    {financeReviewStatus === 'resubmitted' && (
                                                        <div className="text-primary mt-1">
                                                            已由 {record.financeRevisionBy || '提交者/仓库'} 修改
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-muted">-</span>
                                            )}
                                        </td>
                                        <td data-label="出入库时间">
                                            {new Date(record.createdAt).toLocaleDateString()}
                                        </td>
                                        <td data-label="备注">
                                            {record.description || '-'}
                                        </td>
                                        <td data-label="操作">
                                            <div className="d-flex gap-1 flex-column">
                                                {canEditRecord && (
                                                    <div className="d-flex gap-1 mb-1">
                                                        <Button
                                                            variant="outline-warning"
                                                            size="sm"
                                                            onClick={() => handleEditRecord(record)}
                                                            className="flex-grow-1"
                                                        >
                                                            编辑
                                                        </Button>
                                                        {canEditDraft && (
                                                            <Button
                                                                variant="outline-danger"
                                                                size="sm"
                                                                onClick={() => handleDeleteClick(record._id)}
                                                                className="flex-grow-1"
                                                            >
                                                                删除
                                                            </Button>
                                                        )}
                                                    </div>
                                                )}
                                                {isQC && record.type === 'in' && !isNoQCRequired(record) && (
                                                    <>
                                                        {!record.SizeQChecked && (
                                                            <Button
                                                                variant="primary"
                                                                size="sm"
                                                                onClick={() => handleOpenSizeQCModal(record)}
                                                            >
                                                                尺寸质检
                                                            </Button>
                                                        )}
                                                        {!record.AppearanceQChecked && (
                                                            <Button
                                                                variant="info"
                                                                size="sm"
                                                                className="text-white"
                                                                onClick={() => handleOpenAppearanceQCModal(record)}
                                                            >
                                                                外观质检
                                                            </Button>
                                                        )}
                                                    </>
                                                )}

                                                {canSign && !record.signed && (
                                                <Button
                                                    variant="success"
                                                    size="sm"
                                                    onClick={() => handleSignRecord(record._id)}
                                                        disabled={
                                                            signingRecord === record._id
                                                            || isFinanceCorrection
                                                            || (record.type === 'in' && !isNoQCRequired(record) && (!record.SizeQChecked || !record.AppearanceQChecked))
                                                        }
                                                        title={isFinanceCorrection
                                                            ? '需先完成财务意见修改并由财务重新确认'
                                                            : record.type === 'in' && !isNoQCRequired(record) && (!record.SizeQChecked || !record.AppearanceQChecked)
                                                                ? '必须先经过尺寸和外观质检'
                                                                : ''}
                                                >
                                                    {signingRecord === record._id ? (
                                                        <>
                                                            <Spinner animation="border" size="sm" className="me-1" />
                                                                处理中...
                                                        </>
                                                        ) : (
                                                                record.type === 'in' ? '确认入库' : '确认出库'
                                                        )}
                                                </Button>
                                            )}
                                            </div>
                                        </td>
                                    </tr>
                                    );
                                })}
                            </tbody>
                        </Table>
                    )}
                    {totalPages > 1 && (
                        <div className="d-flex justify-content-between align-items-center mt-3">
                            <span className="text-muted small">
                                第 {currentPage} / {totalPages} 页，共 {totalRecords} 条
                            </span>
                            <div className="d-flex gap-2">
                                <Button
                                    variant="outline-secondary"
                                    size="sm"
                                    disabled={currentPage === 1}
                                    onClick={() => fetchRecords(Math.max(1, currentPage - 1))}
                                >
                                    上一页
                                </Button>
                                <Button
                                    variant="outline-secondary"
                                    size="sm"
                                    disabled={currentPage === totalPages}
                                    onClick={() => fetchRecords(Math.min(totalPages, currentPage + 1))}
                                >
                                    下一页
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* QC Modals */}
                    <SizeQCPerformModal 
                        show={showSizeQCModal} 
                        onHide={() => setShowSizeQCModal(false)}
                        record={selectedQCRecord}
                        items={items}
                        currentUser={currentUser}
                        onSuccess={handleQCSuccess}
                    />

                    <AppearanceQCPerformModal 
                        show={showAppearanceQCModal} 
                        onHide={() => setShowAppearanceQCModal(false)}
                        record={selectedQCRecord}
                        items={items}
                        currentUser={currentUser}
                        onSuccess={handleQCSuccess}
                    />

                    <SizeQCDetailsModal 
                        show={showViewSizeQCModal}
                        onHide={() => setShowViewSizeQCModal(false)}
                        record={selectedViewRecord}
                        items={items}
                    />

                    <AppearanceQCDetailsModal 
                        show={showViewAppearanceQCModal}
                        onHide={() => setShowViewAppearanceQCModal(false)}
                        record={selectedViewRecord}
                        items={items}
                    />

                    {/* Edit Modal */}
                    <InventoryRecordEditModal
                        show={showEditModal}
                        onHide={() => setShowEditModal(false)}
                        record={editingRecord}
                        allItems={items}
                        onSuccess={handleEditSuccess}
                    />

                    <Modal
                        show={showFinanceReviewModal}
                        onHide={() => !financeReviewLoading && setShowFinanceReviewModal(false)}
                    >
                        <Modal.Header closeButton>
                            <Modal.Title>财务审核</Modal.Title>
                        </Modal.Header>
                        <Modal.Body>
                            {financeReviewError && <Alert variant="danger">{financeReviewError}</Alert>}
                            <p className="text-muted small">
                                记录：{selectedFinanceRecord?._id}
                            </p>
                            <Form.Group>
                                <Form.Label>财务意见</Form.Label>
                                <Form.Control
                                    as="textarea"
                                    rows={4}
                                    maxLength={2000}
                                    value={financeOpinion}
                                    onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setFinanceOpinion(e.target.value)}
                                    placeholder="如无法确认，请说明需要修改的内容"
                                />
                                <Form.Text className="text-muted">
                                    选择“退回修改”时必须填写，提交者和仓库管理员均可看到。
                                </Form.Text>
                            </Form.Group>
                        </Modal.Body>
                        <Modal.Footer>
                            <Button
                                variant="secondary"
                                onClick={() => setShowFinanceReviewModal(false)}
                                disabled={financeReviewLoading}
                            >
                                取消
                            </Button>
                            <Button
                                variant="outline-danger"
                                onClick={handleSubmitFinanceOpinion}
                                disabled={financeReviewLoading || !financeOpinion.trim()}
                            >
                                退回修改
                            </Button>
                            <Button
                                variant="success"
                                onClick={handleFinanceConfirm}
                                disabled={
                                    financeReviewLoading
                                    || getFinanceReviewStatus(selectedFinanceRecord) === 'changes_requested'
                                }
                            >
                                {financeReviewLoading ? <Spinner animation="border" size="sm" /> : '确认无误'}
                            </Button>
                        </Modal.Footer>
                    </Modal>

                    {/* Delete Confirmation Modal */}
                    <Modal show={showDeleteConfirm} onHide={() => setShowDeleteConfirm(false)}>
                        <Modal.Header closeButton>
                            <Modal.Title>确认删除</Modal.Title>
                        </Modal.Header>
                        <Modal.Body>
                            确定要删除这条库存记录吗？此操作不可撤销。
                        </Modal.Body>
                        <Modal.Footer>
                            <Button variant="secondary" onClick={() => setShowDeleteConfirm(false)}>
                                取消
                            </Button>
                            <Button variant="danger" onClick={handleConfirmDelete}>
                                确认删除
                            </Button>
                        </Modal.Footer>
                    </Modal>

                    {/* Summary */}
                    <Row className="mt-4">
                        <Col md={6}>
                            <Card className="bg-light">
                                <Card.Body>
                                    <h6 className="text-muted mb-2">权限说明：</h6>
                                    <ul className="mb-0 small text-muted">
                                        <li><strong>所有用户</strong>：可以看到系统内所有库存记录</li>
                                        <li><strong>提交者 / INVENTORY</strong>：财务退回后可按财务意见修改入库记录</li>
                                        <li><strong>INVENTORY</strong>：可以确认记录，确认后才会更新实际库存</li>
                                        <li><strong>QC</strong>：负责产品尺寸及外观质检</li>
                                        <li><strong>FINANCE</strong>：可以确认入库记录，或填写意见退回修改</li>
                                    </ul>
                                </Card.Body>
                            </Card>
                        </Col>
                        <Col md={6}>
                            <Card className="bg-light">
                                <Card.Body>
                                    <h6 className="text-muted mb-2">记录状态：</h6>
                                    <ul className="mb-0 small text-muted">
                                        <li><Badge bg="secondary" className="me-1">待质检</Badge>：等待尺寸或外观质检通过</li>
                                        <li><Badge bg="secondary" className="me-1">待确认</Badge>：质检通过，等待仓库管理员最终入库确认</li>
                                        <li><Badge bg="danger" className="me-1">需修改</Badge>：财务已填写意见并退回</li>
                                        <li><Badge bg="warning" text="dark" className="me-1">待复核</Badge>：记录已修改，等待财务重新确认</li>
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

interface InventoryRecordEditModalProps {
    show: boolean;
    onHide: () => void;
    record: InvRecord | null;
    allItems: Item[];
    onSuccess: () => void;
}

function InventoryRecordEditModal({ show, onHide, record, allItems, onSuccess }: InventoryRecordEditModalProps) {
    const [type, setType] = useState<'in' | 'out'>('in');
    const [orderId, setOrderId] = useState('');
    const [description, setDescription] = useState('');
    const [producer, setProducer] = useState('');
    const [producerType, setProducerType] = useState<'employee' | 'supplier' | ''>('');
    const [items, setItems] = useState<{ itemId: string; quantity: number }[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [filteredItems, setFilteredItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (show && record) {
            setType(record.type);
            setOrderId(record.orderId || '');
            setDescription(record.description || '');
            setProducer(record.producer || '');
            setProducerType(record.producerType || '');
            setItems(record.items.map(it => ({ itemId: it.itemId, quantity: it.quantity })));
            setError(null);
        }
    }, [show, record]);

    useEffect(() => {
        if (searchTerm.trim() === '') {
            setFilteredItems([]);
        } else {
            const term = searchTerm.toLowerCase();
            const filtered = allItems.filter((item: Item) => 
                (item.name || '').toLowerCase().includes(term) ||
                (item.designNumber || '').toLowerCase().includes(term)
            );
            setFilteredItems(filtered.slice(0, 5));
        }
    }, [searchTerm, allItems]);

    const handleAddItem = (item: Item) => {
        if (items.some((it: any) => it.itemId === item._id)) {
            alert('该物品已在清单中');
            return;
        }
        setItems([...items, { itemId: item._id, quantity: 1 }]);
        setSearchTerm('');
    };

    const handleRemoveItem = (itemId: string) => {
        setItems(items.filter((it: any) => it.itemId !== itemId));
    };

    const handleQuantityChange = (itemId: string, quantity: number) => {
        setItems(items.map((it: any) => it.itemId === itemId ? { ...it, quantity } : it));
    };

    const isOutOfStock = (itemId: string, quantity: number) => {
        if (type === 'out') {
            const itemData = allItems.find(i => i._id === itemId);
            const currentStock = itemData ? itemData.quantity : 0;
            
            // If the original record was also an 'out' record, we need to add back its quantity
            // to get the "actual" available stock before this record existed.
            let availableStock = currentStock;
            if (record && record.type === 'out') {
                const originalItem = record.items.find(it => it.itemId === itemId);
                if (originalItem) {
                    availableStock += originalItem.quantity;
                }
            }
            
            return availableStock < quantity;
        }
        return false;
    };

    const handleSubmit = async () => {
        if (!record) return;
        if (items.length === 0) {
            setError('请至少添加一个物品');
            return;
        }
        if (items.some((it: any) => it.quantity <= 0)) {
            setError('物品数量必须大于0');
            return;
        }

        // Validate stock levels for outbound operations
        if (type === 'out') {
            const outOfStockItems = items.filter((it: { itemId: string; quantity: number }) => isOutOfStock(it.itemId, it.quantity));
            if (outOfStockItems.length > 0) {
                const itemNames = outOfStockItems.map((it: { itemId: string; quantity: number }) => {
                    const itemData = allItems.find(i => i._id === it.itemId);
                    return itemData?.name || '未知物品';
                });
                setError(`库存不足，无法进行出库操作：${itemNames.join(', ')}`);
                return;
            }
        }

        try {
            setLoading(true);
            await inventoryRecordService.update(record._id, {
                type,
                orderId,
                description,
                producer,
                producerType,
                items
            });
            onSuccess();
        } catch (err: any) {
            console.error('Failed to update record:', err);
            setError(err.response?.data?.message || '更新记录失败');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Modal show={show} onHide={onHide} size="lg">
            <Modal.Header closeButton>
                <Modal.Title>编辑库存记录</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {error && <Alert variant="danger">{error}</Alert>}
                {record?.financeOpinion && !record.financeConfirmed && (
                    <Alert variant="warning">
                        <strong>财务意见：</strong>{record.financeOpinion}
                        <div className="small mt-1">
                            修改保存后，记录会重新提交给财务确认。
                        </div>
                    </Alert>
                )}
                <Form>
                    <Row>
                        <Col md={6}>
                            <Form.Group className="mb-3">
                                <Form.Label>记录类型</Form.Label>
                                <Form.Select 
                                    value={type} 
                                    onChange={(e: ChangeEvent<HTMLSelectElement>) => setType(e.target.value as 'in' | 'out')}
                                    disabled={!!record?.financeOpinion && !record.financeConfirmed}
                                >
                                    <option value="in">入库</option>
                                    <option value="out">出库</option>
                                </Form.Select>
                            </Form.Group>
                        </Col>
                        <Col md={6}>
                            <Form.Group className="mb-3">
                                <Form.Label>关联订单号 (可选)</Form.Label>
                                <Form.Control 
                                    type="text" 
                                    value={orderId} 
                                    onChange={(e: ChangeEvent<HTMLInputElement>) => setOrderId(e.target.value)}
                                    placeholder="请输入订单号"
                                />
                            </Form.Group>
                        </Col>
                    </Row>

                    <Row>
                        <Col md={6}>
                            <Form.Group className="mb-3">
                                <Form.Label>生产者类型</Form.Label>
                                <Form.Select
                                    value={producerType}
                                    onChange={(e: ChangeEvent<HTMLSelectElement>) => setProducerType(e.target.value as 'employee' | 'supplier' | '')}
                                >
                                    <option value="">未指定</option>
                                    <option value="employee">员工</option>
                                    <option value="supplier">供应商</option>
                                </Form.Select>
                            </Form.Group>
                        </Col>
                        <Col md={6}>
                            <Form.Group className="mb-3">
                                <Form.Label>生产者</Form.Label>
                                <Form.Control
                                    type="text"
                                    value={producer}
                                    onChange={(e: ChangeEvent<HTMLInputElement>) => setProducer(e.target.value)}
                                    placeholder="请输入生产者"
                                />
                            </Form.Group>
                        </Col>
                    </Row>

                    <Form.Group className="mb-3">
                        <Form.Label>添加物品</Form.Label>
                        <Form.Control 
                            type="text" 
                            placeholder="搜索图号或产品名称..." 
                            value={searchTerm}
                            onChange={(e: ChangeEvent<HTMLInputElement>) => setSearchTerm(e.target.value)}
                        />
                        {filteredItems.length > 0 && (
                            <Card className="mt-1 shadow-sm">
                                <Table hover size="sm" className="mb-0">
                                    <tbody>
                                        {filteredItems.map((item: Item) => (
                                            <tr key={item._id} style={{ cursor: 'pointer' }} onClick={() => handleAddItem(item)}>
                                                <td>{item.designNumber ? `[${item.designNumber}] ` : ''}{item.name}</td>
                                                <td className="text-end">
                                                    <Button size="sm" variant="link" className="p-0">添加</Button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </Table>
                            </Card>
                        )}
                    </Form.Group>

                    <Form.Label>物品清单</Form.Label>
                    <Table striped bordered hover size="sm">
                        <thead>
                            <tr>
                                <th>图号/名称</th>
                                <th style={{ width: '120px' }}>数量</th>
                                <th style={{ width: '80px' }}>操作</th>
                            </tr>
                        </thead>
                        <tbody>
                            {items.map((it: { itemId: string; quantity: number }) => {
                                const itemData = allItems.find(i => i._id === it.itemId);
                                return (
                                    <tr key={it.itemId}>
                                        <td>{itemData?.designNumber ? `[${itemData.designNumber}] ` : ''}{itemData?.name || '未知'}</td>
                                        <td>
                                            <Form.Control 
                                                type="number" 
                                                size="sm" 
                                                value={it.quantity} 
                                                onChange={(e: ChangeEvent<HTMLInputElement>) => handleQuantityChange(it.itemId, parseInt(e.target.value) || 0)}
                                                className={isOutOfStock(it.itemId, it.quantity) ? 'border-danger' : ''}
                                            />
                                            {isOutOfStock(it.itemId, it.quantity) && (
                                                <small className="text-danger d-block">
                                                    库存不足！
                                                </small>
                                            )}
                                        </td>
                                        <td>
                                            <Button variant="outline-danger" size="sm" onClick={() => handleRemoveItem(it.itemId)}>删除</Button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </Table>

                    <Form.Group className="mb-3">
                        <Form.Label>备注说明</Form.Label>
                        <Form.Control 
                            as="textarea" 
                            rows={3} 
                            value={description} 
                            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setDescription(e.target.value)}
                        />
                    </Form.Group>
                </Form>
            </Modal.Body>
            <Modal.Footer>
                <Button variant="secondary" onClick={onHide}>取消</Button>
                <Button variant="primary" onClick={handleSubmit} disabled={loading}>
                    {loading ? <Spinner animation="border" size="sm" /> : '保存更改'}
                </Button>
            </Modal.Footer>
        </Modal>
    );
}
