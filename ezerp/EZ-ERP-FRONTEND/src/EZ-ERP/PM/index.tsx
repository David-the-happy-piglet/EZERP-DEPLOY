import { orderDate } from '../utils/businessDate';
import { normalizeVersion } from '../utils/productVersion';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Badge, Button, Card, Col, Form, Modal, Row, Spinner, Table } from 'react-bootstrap';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { orderService } from '../services/api';
import { getOrderStatusDisplay } from '../utils/translations';
import { hasAnyRole, Role } from '../utils/roles';
import type { Order, ProductionProcessStep, ProcessStepType } from '../types';

const PROCESS_LABELS: Record<ProcessStepType, string> = {
    CUTTING: '线切割',
    MACHINING: '机加工',
    SURFACE: '表面处理',
    SECONDARY_MACHINING: '二次机加工',
    WIRE_THREAD_INSERT: '钢丝螺套安装'
};

const PROCESS_OPTIONS = Object.entries(PROCESS_LABELS) as Array<[ProcessStepType, string]>;

const STEP_INFO_FIELDS: Record<ProcessStepType, { field: keyof ProductionProcessStep; label: string; key: string; type?: string; placeholder?: string }[]> = {
    CUTTING: [
        { field: 'cuttingInfo', label: '锭子号', key: 'ingotNumber' },
        { field: 'cuttingInfo', label: '下料数量', key: 'blankQuantity', type: 'number' },
        { field: 'cuttingInfo', label: '材质', key: 'material' },
        { field: 'cuttingInfo', label: '补料数量', key: 'supplementQuantity', type: 'number' },
        { field: 'cuttingInfo', label: '材料密度', key: 'materialDensity', type: 'number' },
        { field: 'cuttingInfo', label: '材料重量', key: 'materialWeight', type: 'number' },
        { field: 'cuttingInfo', label: '下料尺寸', key: 'blankSize' },
        { field: 'cuttingInfo', label: '切割面积', key: 'cuttingArea', type: 'number' },
        { field: 'cuttingInfo', label: '机加工尺寸', key: 'machiningSize' }
    ],
    MACHINING: [
        { field: 'machiningInfo', label: '机加工时间', key: 'machiningTime', type: 'number' },
        { field: 'machiningInfo', label: '工装', key: 'tooling' },
        { field: 'machiningInfo', label: '机床号', key: 'machineNumber' }
    ],
    SECONDARY_MACHINING: [
        { field: 'secondaryMachiningInfo', label: '机加工时间', key: 'machiningTime', type: 'number' },
        { field: 'secondaryMachiningInfo', label: '工装', key: 'tooling' },
        { field: 'secondaryMachiningInfo', label: '机床号', key: 'machineNumber' }
    ],
    SURFACE: [
        { field: 'surfaceInfo', label: '表处类型', key: 'surfaceType' },
        { field: 'surfaceInfo', label: '表处单价', key: 'surfaceUnitPrice', type: 'number' },
        { field: 'surfaceInfo', label: '表处面积', key: 'surfaceArea', type: 'number' }
    ],
    WIRE_THREAD_INSERT: [
        { field: 'wireThreadInsertInfo', label: '钢丝螺套型号', key: 'insertModel' },
        { field: 'wireThreadInsertInfo', label: '钢丝螺套数量', key: 'insertQuantity', type: 'number' }
    ]
};

const orderItemKey = (item: Order['items'][number]) => (item as any)._id || (typeof item.itemId === 'string' ? item.itemId : item.itemId?._id);

export default function ProjectManagement() {
    const navigate = useNavigate();
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [orders, setOrders] = useState<Order[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
    const [showFeedbackModal, setShowFeedbackModal] = useState(false);
    const [showProcessModal, setShowProcessModal] = useState(false);
    const [editingProcessItem, setEditingProcessItem] = useState<Order['items'][number] | null>(null);
    const [editingStep, setEditingStep] = useState<ProductionProcessStep | null>(null);
    const [newFeedback, setNewFeedback] = useState<Record<string, string>>({});
    const [processDraft, setProcessDraft] = useState<ProductionProcessStep[]>([]);
    const [stepDraft, setStepDraft] = useState<any>({});
    const canSalesEdit = hasAnyRole(currentUser, Role.ADMIN, Role.MKT);
    const canSetProcess = hasAnyRole(currentUser, Role.ADMIN, Role.PMANAGER);

    useEffect(() => {
        fetchOrders();
    }, []);

    const [params, setParams] = useSearchParams();
    const orderFilter = params.get('order');
    const [query, setQuery] = useState('');
    const activeOrders = useMemo(() => {
        const search = query.trim().toLowerCase();
        return orders.filter(order => {
            if (orderFilter && order.orderNumber !== orderFilter) return false;
            if (!orderFilter && !['PENDING', 'PROCESSING', 'SHIPPED'].includes(order.status)) return false;
            return !search || [order.orderNumber, order.customer?.companyName, order.customer?.CompanyNickname,
                ...(order.items || []).flatMap(item => [item.designNumber, item.itemName, normalizeVersion(item.version)])]
                .some(field => field?.toLowerCase().includes(search));
        });
    }, [orders, query, orderFilter]);

    const fetchOrders = async () => {
        try {
            setLoading(true);
            const response = await orderService.getAll();
            const transformedOrders = (response.data as any[]).map((order: any) => {
                const customer = order.customer || (order.customerId && typeof order.customerId === 'object' ? order.customerId : null);
                return {
                    ...order,
                    customer: customer ? {
                        _id: customer._id || '',
                        companyName: customer.companyName || customer.CompanyNickname || 'Unknown',
                        CompanyNickname: customer.CompanyNickname || '',
                        name: customer.name || '',
                        department: customer.department || '',
                        position: customer.position || '',
                        phone: customer.phone || '',
                        address: customer.address || ''
                    } : {
                        _id: typeof order.customerId === 'string' ? order.customerId : order.customerId?._id || '',
                        companyName: 'Unknown',
                        CompanyNickname: '',
                        name: '',
                        department: '',
                        position: '',
                        phone: '',
                        address: ''
                    }
                };
            });
            setOrders(transformedOrders as Order[]);
            setError(null);
        } catch (err: any) {
            setError(err.response?.data?.message || '加载订单失败');
        } finally {
            setLoading(false);
        }
    };

    const replaceOrder = (updatedOrder: Order) => {
        setOrders(prev => prev.map(order => order._id === updatedOrder._id ? updatedOrder : order));
        setSelectedOrder(updatedOrder);
    };

    const formatDateTime = (value?: string) => {
        if (!value) return '-';
        return new Date(value).toLocaleString();
    };

    const handleToggleAccepted = async (item: Order['items'][number]) => {
        if (!selectedOrder) return;
        const response = await orderService.markCustomerAccepted(selectedOrder._id, orderItemKey(item), !item.customerAccepted);
        replaceOrder(response.data as Order);
    };

    const handleAddFeedback = async (item: Order['items'][number]) => {
        if (!selectedOrder) return;
        const itemKey = orderItemKey(item);
        const content = (newFeedback[itemKey] || '').trim();
        if (!content) return;
        const response = await orderService.addCustomerFeedback(selectedOrder._id, itemKey, {
            content,
            createdBy: currentUser?.username || ''
        });
        setNewFeedback(prev => ({ ...prev, [itemKey]: '' }));
        replaceOrder(response.data as Order);
    };

    const handleToggleFeedbackStatus = async (item: Order['items'][number], feedbackId: string, currentStatus: '处理中' | '已处理') => {
        if (!selectedOrder) return;
        const status = currentStatus === '已处理' ? '处理中' : '已处理';
        const response = await orderService.updateCustomerFeedback(selectedOrder._id, orderItemKey(item), feedbackId, { status });
        replaceOrder(response.data as Order);
    };

    const openProcessEditor = (item: Order['items'][number]) => {
        setEditingProcessItem(item);
        setProcessDraft([...(item.productionProcess || [])].sort((a, b) => a.sequence - b.sequence));
        setEditingStep(null);
        setShowProcessModal(false);
    };

    const saveProcessDraft = async () => {
        if (!selectedOrder || !editingProcessItem) return;
        const response = await orderService.setProductionProcess(selectedOrder._id, orderItemKey(editingProcessItem), processDraft, currentUser?.username || '');
        replaceOrder(response.data as Order);
        setEditingProcessItem(null);
        setShowProcessModal(true);
    };

    const importTemplate = async (item: Order['items'][number]) => {
        if (!selectedOrder) return;
        const response = await orderService.importProductionTemplate(selectedOrder._id, orderItemKey(item), currentUser?.username || '');
        replaceOrder(response.data as Order);
    };

    const addProcessStep = () => {
        const type = PROCESS_OPTIONS[0][0];
        setProcessDraft(prev => [...prev, {
            _id: `local-${Date.now()}`,
            type,
            sequence: prev.length + 1
        } as ProductionProcessStep]);
    };

    const updateProcessStepType = (index: number, type: ProcessStepType) => {
        setProcessDraft(prev => prev.map((step, idx) => idx === index ? { ...step, type } : step).map((step, idx) => ({ ...step, sequence: idx + 1 })));
    };

    const moveProcessStep = (index: number, delta: number) => {
        const nextIndex = index + delta;
        if (nextIndex < 0 || nextIndex >= processDraft.length) return;
        const next = [...processDraft];
        const [step] = next.splice(index, 1);
        next.splice(nextIndex, 0, step);
        setProcessDraft(next.map((row, idx) => ({ ...row, sequence: idx + 1 })));
    };

    const removeProcessStep = (index: number) => {
        setProcessDraft(prev => prev.filter((_, idx) => idx !== index).map((row, idx) => ({ ...row, sequence: idx + 1 })));
    };

    const openStepInfo = (item: Order['items'][number], step: ProductionProcessStep) => {
        setEditingProcessItem(item);
        setEditingStep(step);
        setStepDraft(JSON.parse(JSON.stringify(step)));
    };

    const canEditStepInfo = (step?: ProductionProcessStep | null) => {
        if (!step) return false;
        if (hasAnyRole(currentUser, Role.ADMIN)) return true;
        if (step.type === 'CUTTING') return hasAnyRole(currentUser, Role.CUTTING);
        if (step.type === 'MACHINING' || step.type === 'SECONDARY_MACHINING' || step.type === 'WIRE_THREAD_INSERT') return hasAnyRole(currentUser, Role.MACHINING);
        if (step.type === 'SURFACE') return hasAnyRole(currentUser, Role.MKT, Role.PLATING);
        return false;
    };

    const saveStepInfo = async () => {
        if (!selectedOrder || !editingProcessItem || !editingStep) return;
        const response = await orderService.updateProductionProcessStep(
            selectedOrder._id,
            orderItemKey(editingProcessItem),
            editingStep._id,
            { ...stepDraft, updatedBy: currentUser?.username || '' }
        );
        replaceOrder(response.data as Order);
        setEditingProcessItem(null);
        setEditingStep(null);
    };

    const calculateShippingProgress = (order: Order) => {
        const totalQuantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
        const dispatchedQuantity = order.items.reduce((sum, item) => sum + (item.dispatchedQuantity || 0), 0);
        return totalQuantity === 0 ? 0 : Math.round((dispatchedQuantity / totalQuantity) * 100);
    };

    if (loading) {
        return <div className="h-100 d-flex align-items-center justify-content-center"><Spinner animation="border" /></div>;
    }

    return (
        <div className="h-100">
            <Card className="h-100">
                <Card.Header>
                    <h3 className="mb-0">项目管理</h3>
                </Card.Header>
                <Card.Body className="overflow-auto">
                    {error && <Alert variant="danger">{error}</Alert>}
                    <div className="erp-filter">
                        <Form.Control type="search" aria-label="搜索项目" placeholder="搜索订单、客户、图号或产品"
                            value={query} onChange={event => setQuery(event.target.value)} />
                        {orderFilter && <Button variant="outline-secondary" onClick={() => setParams({}, { replace: true })}>
                            {orderFilter} ×</Button>}
                        <span>共 {activeOrders.length} 个项目</span>
                    </div>
                    <Table hover responsive className="erp-records">
                        <thead>
                            <tr>
                                <th>订单号</th>
                                <th>截止日期</th>
                                <th>状态</th>
                                <th>客户</th>
                                <th>发货进度</th>
                                <th>操作</th>
                            </tr>
                        </thead>
                        <tbody>
                            {activeOrders.map(order => (
                                <tr key={order._id}>
                                    <td data-label="订单号">{order.orderNumber}</td>
                                    <td data-label="截止日期">{orderDate(order.dueDate)}</td>
                                    <td data-label="状态"><Badge bg={order.status === 'COMPLETED' ? 'success' : 'primary'}>{getOrderStatusDisplay(order.status)}</Badge></td>
                                    <td data-label="客户">{order.customer?.companyName || '未关联客户'}</td>
                                    <td data-label="发货进度">{calculateShippingProgress(order)}%</td>
                                    <td data-label="操作"><div className="erp-row-actions">
                                        <Button size="sm" variant="outline-primary" className="me-2" onClick={() => navigate(`/EZERP/Orders/${order.orderNumber}`)}>
                                            订单概览
                                        </Button>
                                        <Button size="sm" variant="outline-info" className="me-2" onClick={() => { setSelectedOrder(order); setShowFeedbackModal(true); }}>
                                            客户反馈
                                        </Button>
                                        <Button size="sm" variant="outline-success" className="me-2" onClick={() => { setSelectedOrder(order); setShowProcessModal(true); }}>
                                            生产工艺
                                        </Button>
                                        <Button size="sm" variant="success" onClick={() => navigate(`/EZERP/PM/${order.orderNumber}/Production`)}>
                                            生产进度
                                        </Button>
                                        {hasAnyRole(currentUser, Role.MACHINING) && order.status !== 'CANCELLED' &&
                                            <Button size="sm" onClick={() => navigate('/EZERP/Machining?order=' + encodeURIComponent(order.orderNumber))}>报工</Button>}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {activeOrders.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="text-center text-muted">{query || orderFilter ? '没有匹配的订单' : '没有进行中的订单'}</td>
                                </tr>
                            )}
                        </tbody>
                    </Table>
                </Card.Body>
            </Card>

            <Modal show={showFeedbackModal} onHide={() => setShowFeedbackModal(false)} size="xl">
                <Modal.Header closeButton>
                    <Modal.Title>客户反馈 - {selectedOrder?.orderNumber}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Table bordered hover responsive>
                        <thead>
                            <tr>
                                <th>图号</th>
                                <th>名称</th>
                                <th>客户接收</th>
                                <th>反馈条目</th>
                                <th>新增反馈</th>
                            </tr>
                        </thead>
                        <tbody>
                            {selectedOrder?.items.map(item => {
                                const key = orderItemKey(item);
                                return (
                                    <tr key={key}>
                                        <td>{item.designNumber} {normalizeVersion(item.version)}</td>
                                        <td>{item.itemName}</td>
                                        <td>
                                            {canSalesEdit ? (
                                                <Button
                                                    size="sm"
                                                    variant={item.customerAccepted ? 'success' : 'outline-secondary'}
                                                    onClick={() => handleToggleAccepted(item)}
                                                >
                                                    {item.customerAccepted ? '客户已接收' : '未接收'}
                                                </Button>
                                            ) : (
                                                item.customerAccepted ? <Badge bg="success">客户已接收</Badge> : <Badge bg="secondary">未接收</Badge>
                                            )}
                                        </td>
                                        <td>
                                            {(item.customerFeedback || []).length === 0 ? <span className="text-muted">无</span> : (
                                                <div className="d-flex flex-column gap-2">
                                                    {(item.customerFeedback || []).map(feedback => (
                                                        <div key={feedback._id} className="border rounded p-2">
                                                            <div className="d-flex justify-content-between gap-3">
                                                                <div>{feedback.content}</div>
                                                                <small className="text-muted flex-shrink-0">{formatDateTime(feedback.createdAt)}</small>
                                                            </div>
                                                            <div className="d-flex align-items-center gap-2 mt-1">
                                                                {canSalesEdit ? (
                                                                    <Button
                                                                        size="sm"
                                                                        variant={feedback.status === '已处理' ? 'success' : 'outline-warning'}
                                                                        onClick={() => handleToggleFeedbackStatus(item, feedback._id, feedback.status)}
                                                                    >
                                                                        {feedback.status}
                                                                    </Button>
                                                                ) : (
                                                                    <Badge bg={feedback.status === '已处理' ? 'success' : 'warning'}>{feedback.status}</Badge>
                                                                )}
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </td>
                                        <td style={{ minWidth: 260 }}>
                                            {canSalesEdit ? (
                                                <div className="d-flex gap-2">
                                                    <Form.Control
                                                        size="sm"
                                                        value={newFeedback[key] || ''}
                                                        onChange={(e) => setNewFeedback(prev => ({ ...prev, [key]: e.target.value }))}
                                                        placeholder="填写客户反馈"
                                                    />
                                                    <Button size="sm" onClick={() => handleAddFeedback(item)}>添加</Button>
                                                </div>
                                            ) : (
                                                <span className="text-muted">只读</span>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </Table>
                </Modal.Body>
            </Modal>

            <Modal show={showProcessModal} onHide={() => setShowProcessModal(false)} size="xl">
                <Modal.Header closeButton>
                    <Modal.Title>生产工艺 - {selectedOrder?.orderNumber}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Table bordered hover responsive>
                        <thead>
                            <tr>
                                <th>图号</th>
                                <th>名称</th>
                                <th>生产流程</th>
                                <th>操作</th>
                            </tr>
                        </thead>
                        <tbody>
                            {selectedOrder?.items.map(item => (
                                <tr key={orderItemKey(item)}>
                                    <td>{item.designNumber} {normalizeVersion(item.version)}</td>
                                    <td>{item.itemName}</td>
                                    <td>
                                        {(item.productionProcess || []).length === 0 ? <span className="text-muted">未设置</span> : (
                                            <div className="d-flex flex-wrap gap-2">
                                                {[...(item.productionProcess || [])].sort((a, b) => a.sequence - b.sequence).map(step => (
                                                    <Button key={step._id} size="sm" variant="outline-secondary" onClick={() => openStepInfo(item, step)}>
                                                        {step.sequence}. {PROCESS_LABELS[step.type]}
                                                    </Button>
                                                ))}
                                            </div>
                                        )}
                                    </td>
                                    <td>
                                        {canSetProcess && (
                                            <>
                                                <Button size="sm" variant="outline-primary" className="me-2" onClick={() => openProcessEditor(item)}>
                                                    {(item.productionProcess || []).length === 0 ? '添加生产流程' : '编辑生产流程'}
                                                </Button>
                                                <Button size="sm" variant="outline-success" onClick={() => importTemplate(item)}>
                                                    一键导入模版流程
                                                </Button>
                                            </>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                </Modal.Body>
            </Modal>

            <Modal show={!!editingProcessItem && !editingStep} onHide={() => { setEditingProcessItem(null); setShowProcessModal(true); }} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>编辑生产流程 - {editingProcessItem?.designNumber}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Table bordered hover>
                        <thead>
                            <tr>
                                <th>顺序</th>
                                <th>流程</th>
                                <th>操作</th>
                            </tr>
                        </thead>
                        <tbody>
                            {processDraft.map((step, index) => (
                                <tr key={step._id}>
                                    <td>{index + 1}</td>
                                    <td>
                                        <Form.Select value={step.type} onChange={(e) => updateProcessStepType(index, e.target.value as ProcessStepType)}>
                                            {PROCESS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </Form.Select>
                                    </td>
                                    <td>
                                        <Button size="sm" variant="outline-secondary" className="me-1" onClick={() => moveProcessStep(index, -1)}>上移</Button>
                                        <Button size="sm" variant="outline-secondary" className="me-1" onClick={() => moveProcessStep(index, 1)}>下移</Button>
                                        <Button size="sm" variant="outline-danger" onClick={() => removeProcessStep(index)}>删除</Button>
                                    </td>
                                </tr>
                            ))}
                            {processDraft.length === 0 && <tr><td colSpan={3} className="text-center text-muted">暂无流程</td></tr>}
                        </tbody>
                    </Table>
                    <Button variant="outline-primary" onClick={addProcessStep}>添加流程</Button>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => { setEditingProcessItem(null); setShowProcessModal(true); }}>取消</Button>
                    <Button onClick={saveProcessDraft}>保存流程</Button>
                </Modal.Footer>
            </Modal>

            <Modal show={!!editingStep} onHide={() => { setEditingStep(null); setEditingProcessItem(null); }} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>{editingStep ? PROCESS_LABELS[editingStep.type] : ''}补充信息</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {editingStep && (
                        <Row>
                            {STEP_INFO_FIELDS[editingStep.type].map(field => {
                                const info = stepDraft[field.field] || {};
                                const readOnly = !canEditStepInfo(editingStep);
                                return (
                                    <Col md={6} key={`${field.field}-${field.key}`}>
                                        <Form.Group className="mb-3">
                                            <Form.Label>{field.label}</Form.Label>
                                            <Form.Control
                                                type={field.type || 'text'}
                                                value={info[field.key] ?? ''}
                                                disabled={readOnly}
                                                placeholder={field.placeholder}
                                                onChange={(e) => setStepDraft((prev: any) => ({
                                                    ...prev,
                                                    [field.field]: {
                                                        ...(prev[field.field] || {}),
                                                        [field.key]: field.type === 'number' ? Number(e.target.value) : e.target.value
                                                    }
                                                }))}
                                            />
                                        </Form.Group>
                                    </Col>
                                );
                            })}
                        </Row>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => { setEditingStep(null); setEditingProcessItem(null); }}>关闭</Button>
                    {canEditStepInfo(editingStep) && <Button onClick={saveStepInfo}>保存</Button>}
                </Modal.Footer>
            </Modal>
        </div>
    );
}
