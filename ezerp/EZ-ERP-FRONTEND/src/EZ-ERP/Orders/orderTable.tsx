import { chinaDay, isOverdue, orderDate } from '../utils/businessDate';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import type { RootState } from '../store';
import { normalizeVersion } from '../utils/productVersion';
import { useState, useEffect, useRef, ChangeEvent } from 'react';
import { useLocation } from 'react-router-dom';
import { Table, Button, Form, Alert, Modal, Spinner, Row, Col, Badge } from 'react-bootstrap';
import { orderService } from '../services/api';
import { getOrderStatusDisplay } from '../utils/translations';
import type { Order } from '../types';

type SortField = 'orderNumber' | 'dueDate' | 'receivedDate' | 'createdAt' | 'status' | 'shippingProgress';
type SortDirection = 'asc' | 'desc';
const PAGE_SIZE = 30;

interface OrderTableProps {
    onOrderClick: (orderNumber: string) => void;
    onEditOrder: (orderNumber: string) => void;
    onCreateOrder: () => void;
    canManageOrders: boolean;
}

export default function OrderTable({ onOrderClick, onEditOrder, onCreateOrder, canManageOrders }: OrderTableProps) {
    const location = useLocation();
    const operator = useSelector((state: RootState) => state.accountReducer.currentUser?.role === 'MACHINING');
    const year = new URLSearchParams(location.search).get('year');
    const [orders, setOrders] = useState<Order[]>([]);
    const [filteredOrders, setFilteredOrders] = useState<Order[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState<string>('');
    const [sortField, setSortField] = useState<SortField>('createdAt');
    const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [currentPage, setCurrentPage] = useState(1);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState<any>(null);
    const [showResultModal, setShowResultModal] = useState(false);

    // Progress modal states
    const [showProgressModal, setShowProgressModal] = useState(false);
    const [selectedOrderForProgress, setSelectedOrderForProgress] = useState<Order | null>(null);

    useEffect(() => {
        const queryParams = new URLSearchParams(location.search);
        const status = queryParams.get('status');
        setStatusFilter(status || '');
    }, [location.search]);

    useEffect(() => {
        fetchOrders();
    }, []);

    useEffect(() => {
        let filtered = [...orders];

        if (year) filtered = filtered.filter(order => order.createdAt && Number.isFinite(Date.parse(order.createdAt))
            && chinaDay(new Date(order.createdAt)).slice(0, 4) === year);
        const term = searchTerm.trim().toLowerCase();
        if (term) {
            filtered = filtered.filter(order =>
                [order.orderNumber, order.customer?.companyName, order.customer?.CompanyNickname, order.description,
                    ...(order.items || []).flatMap(item => {
                        const product = typeof item.itemId === 'object' ? item.itemId : undefined;
                        return [item.itemName || product?.name, item.designNumber || product?.designNumber,
                            normalizeVersion(item.version || product?.version)];
                    })].some(value => value?.toLowerCase().includes(term))
            );
        }

        // Apply status filter
        if (statusFilter !== '') {
            if (statusFilter === 'IN_PROGRESS') {
                filtered = filtered.filter(order => order.status !== 'COMPLETED' && order.status !== 'CANCELLED');
            } else {
                filtered = filtered.filter(order => order.status === statusFilter);
            }
        }

        // Apply sorting
        filtered.sort((a, b) => {
            let aValue: any, bValue: any;

            switch (sortField) {
                case 'orderNumber':
                    aValue = a.orderNumber;
                    bValue = b.orderNumber;
                    break;
                case 'dueDate':
                    aValue = new Date(a.dueDate).getTime();
                    bValue = new Date(b.dueDate).getTime();
                    break;
                case 'receivedDate':
                    aValue = a.receivedDate ? new Date(a.receivedDate).getTime() : 0;
                    bValue = b.receivedDate ? new Date(b.receivedDate).getTime() : 0;
                    break;
                case 'createdAt':
                    aValue = new Date(a.createdAt).getTime();
                    bValue = new Date(b.createdAt).getTime();
                    break;
                case 'status':
                    aValue = a.status;
                    bValue = b.status;
                    break;
                case 'shippingProgress':
                    aValue = calculateShippingProgress(a);
                    bValue = calculateShippingProgress(b);
                    break;
                default:
                    return 0;
        }

            if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
            if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
            return 0;
        });

        setFilteredOrders(filtered);
        setCurrentPage(1);
    }, [searchTerm, statusFilter, sortField, sortDirection, orders, year]);

    const fetchOrders = async () => {
        try {
            setLoading(true);
            const response = await orderService.getAll();
            // Transform backend data to match frontend Order type
            const transformedOrders = (response.data as any[]).map((order: any) => {
                // Handle customer data - backend might return customerId as populated object or just ID
                const customer = order.customer || (order.customerId && typeof order.customerId === 'object' ? order.customerId : null);
                return {
                    ...order,
                    customer: customer ? {
                        _id: customer._id || '',
                        companyName: customer.companyName || '未关联客户',
                        CompanyNickname: customer.CompanyNickname || '',
                        name: customer.name || '',
                        department: customer.department || '',
                        position: customer.position || '',
                        phone: customer.phone || '',
                        address: customer.address || ''
                    } : {
                        _id: typeof order.customerId === 'string' ? order.customerId : order.customerId?._id || '',
                        companyName: '未关联客户',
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
            setFilteredOrders(transformedOrders as Order[]);
            setLoading(false);
        } catch (err: any) {
            setError(err.response?.data?.message || '加载订单失败');
            setLoading(false);
        }
    };

    const handleImportClick = () => {
        fileInputRef.current?.click();
    };

    const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        try {
            setImporting(true);
            const response = await orderService.batchImport(file);
            setImportResult(response.data);
            setShowResultModal(true);
            fetchOrders(); // Refresh table
        } catch (err: any) {
            alert('导入失败: ' + (err.response?.data?.error || err.message));
        } finally {
            setImporting(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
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

    const calculateShippingProgress = (order: Order) => {
        const totalQuantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
        const dispatchedQuantity = order.items.reduce((sum, item) => sum + (item.dispatchedQuantity || 0), 0);

        if (totalQuantity === 0) return 0;
        return Math.round((dispatchedQuantity / totalQuantity) * 100);
    };

    const handleShowProgress = (order: Order) => {
        setSelectedOrderForProgress(order);
        setShowProgressModal(true);
    };

    const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
    const paginatedOrders = filteredOrders.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    if (loading && orders.length === 0) {
        return <div className="container mt-4">正在加载订单…</div>;
    }

    if (error) {
        return (
            <div className="container mt-4">
                <Alert variant="danger">{error}</Alert>
            </div>
        );
    }

    return (
        <div className="erp-orders">
            <div className="erp-filter">
                <span>共 {filteredOrders.length} 份订单</span>
                {year && <Link to={statusFilter ? '?status=' + encodeURIComponent(statusFilter) : '/EZERP/Orders'} replace>
                    {year} 年 · 查看所有年份</Link>}
                {canManageOrders && (
                    <div className="d-flex gap-2">
                    <Button variant="primary" onClick={onCreateOrder}>
                        新建订单
                    </Button>
                        <Button variant="outline-success" onClick={handleImportClick} disabled={importing}>
                            {importing ? <><Spinner size="sm" /> 导入中...</> : '批量导入'}
                        </Button>
                        <input
                            type="file"
                            ref={fileInputRef}
                            style={{ display: 'none' }}
                            accept=".xlsx, .xls"
                            onChange={handleFileChange}
                        />
                    </div>
                )}
            </div>

            <Modal show={showResultModal} onHide={() => setShowResultModal(false)}>
                <Modal.Header closeButton>
                    <Modal.Title>导入结果</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {importResult && (
                        <div>
                            <p className="text-success">✅ 新建产品: {importResult.itemsCreated}</p>
                            <p className="text-success">✅ 新建客户: {importResult.customersCreated}</p>
                            <p className="text-success">✅ 新建订单: {importResult.ordersCreated}</p>
                            <p className="text-muted">⏭️ 跳过已存在订单: {importResult.skippedOrders}</p>

                            {importResult.errors && importResult.errors.length > 0 && (
                                <div className="mt-3">
                                    <h6 className="text-danger">错误详情 ({importResult.errors.length}):</h6>
                                    <ul className="small text-danger">
                                        {importResult.errors.map((err: any, idx: number) => (
                                            <li key={idx}>订单 {err.orderNumber}: {err.error}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowResultModal(false)}>
                        关闭
                    </Button>
                </Modal.Footer>
            </Modal>

            {/* Progress Details Modal */}
            <Modal show={showProgressModal} onHide={() => setShowProgressModal(false)} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>发货详情 - 订单 {selectedOrderForProgress?.orderNumber}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {selectedOrderForProgress && (
                        <>
                            <div className="mb-3">
                                <strong>总体进度: </strong>
                                <span className="ms-2 badge bg-primary">
                                    {calculateShippingProgress(selectedOrderForProgress)}%
                                </span>
                            </div>
                            <Table striped bordered hover size="sm">
                                <thead>
                                    <tr>
                                        <th>图号</th>
                                        <th>版本</th>
                                        <th>产品名称</th>
                                        <th>总订单数</th>
                                        <th>已发货数</th>
                                        <th>进度</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {selectedOrderForProgress.items.map((item, index) => {
                                        const progress = item.quantity > 0
                                            ? Math.round(((item.dispatchedQuantity || 0) / item.quantity) * 100)
                                            : 0;
                                        return (
                                            <tr key={index}>
                                                <td>{item.designNumber}</td>
                                                <td>{normalizeVersion(item.version)}</td>
                                                <td>{item.itemName || (typeof item.itemId === 'object' ? (item.itemId as any).name : item.itemId)}</td>
                                                <td>{item.quantity}</td>
                                                <td>{item.dispatchedQuantity || 0}</td>
                                                <td>
                                                    <div className="d-flex align-items-center">
                                                        <div className="progress flex-grow-1" style={{ height: '10px' }}>
                                                            <div
                                                                className={`progress-bar ${progress === 100 ? 'bg-success' : 'bg-primary'}`}
                                                                role="progressbar"
                                                                style={{ width: `${progress}%` }}
                                                                aria-valuenow={progress}
                                                                aria-valuemin={0}
                                                                aria-valuemax={100}
                                                            ></div>
                                                        </div>
                                                        <span className="ms-2 small">{progress}%</span>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </Table>
                        </>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowProgressModal(false)}>
                        关闭
                    </Button>
                </Modal.Footer>
            </Modal>

            <Row className="mb-3">
                <Col md={8}>
                    <Form.Group>
                <Form.Control
                    type="text"
                            aria-label="搜索订单" placeholder="搜索订单号、客户、产品、图号、版本或描述"
                    value={searchTerm}
                            onChange={(e: ChangeEvent<HTMLInputElement>) => setSearchTerm(e.target.value)}
                />
            </Form.Group>
                </Col>
                <Col md={4}>
                    <Form.Group>
                        <Form.Select
                            aria-label="订单状态" value={statusFilter}
                            onChange={(e: ChangeEvent<HTMLSelectElement>) => setStatusFilter(e.target.value)}
                        >
                            <option value="">所有状态</option>
                            <option value="IN_PROGRESS">进行中</option>
                            <option value="BIDDING">投标中</option>
                            <option value="PENDING">待处理</option>
                            <option value="PROCESSING">处理中</option>
                            <option value="SHIPPED">已发货</option>
                            <option value="CANCELLED">已取消</option>
                            <option value="COMPLETED">已完成</option>
                        </Form.Select>
                    </Form.Group>
                </Col>
            </Row>

            <Table hover responsive className="erp-records">
                <thead>
                    <tr>
                        <th aria-sort={sortField !== 'orderNumber' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('orderNumber')}>订单号{getSortIcon('orderNumber')}</button>
                                    </th>
                        <th>客户</th>
                        <th>商品</th>
                        <th aria-sort={sortField !== 'status' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('status')}>状态{getSortIcon('status')}</button>
                                    </th>
                        <th aria-sort={sortField !== 'shippingProgress' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('shippingProgress')}>发货进度{getSortIcon('shippingProgress')}</button>
                                    </th>
                        <th aria-sort={sortField !== 'receivedDate' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('receivedDate')}>下单日期{getSortIcon('receivedDate')}</button>
                                    </th>
                        <th aria-sort={sortField !== 'dueDate' ? 'none' : sortDirection === 'asc' ? 'ascending' : 'descending'}>
                                        <button className="erp-sort" type="button" onClick={() => handleSort('dueDate')}>交付日期{getSortIcon('dueDate')}</button>
                                    </th>
                        {(canManageOrders || operator) && <th className="text-center">操作</th>}
                    </tr>
                </thead>
                <tbody>
                    {filteredOrders.length === 0 ? (
                        <tr>
                            <td colSpan={canManageOrders || operator ? 8 : 7} className="text-center">没有找到匹配的订单</td>
                        </tr>
                    ) : (
                        paginatedOrders.map((order: Order) => (
                        <tr key={order._id}>
                            <td data-label="订单号">
                                <Button
                                    variant="link"
                                        className="p-0 fw-bold text-decoration-none"
                                    onClick={() => onOrderClick(order.orderNumber)}
                                >
                                    {order.orderNumber}
                                </Button>
                            </td>
                            <td data-label="客户">{(order.customer as any)?.CompanyNickname || order.customer?.companyName || 'Unknown'}</td>
                            <td data-label="商品">
                                    <ul className="list-unstyled mb-0 small">
                                    {order.items.map((item: Order['items'][0], index: number) => (
                                        <li key={index}>
                                                <strong>{item.itemName || (typeof item.itemId === 'object' ? (item.itemId as any).name : item.itemId)}</strong>
                                                <span className="text-muted"> {item.designNumber || '-'} {normalizeVersion(item.version)} ({item.quantity})</span>
                                        </li>
                                    ))}
                                </ul>
                            </td>
                                <td data-label="状态">
                                    <Badge bg={
                                        order.status === 'COMPLETED' ? 'success' :
                                        order.status === 'CANCELLED' ? 'secondary' :
                                        order.status === 'SHIPPED' ? 'info' :
                                        'primary'
                                    }>
                                        {getOrderStatusDisplay(order.status)}
                                    </Badge>
                                </td>
                                <td data-label="发货进度" className="text-center">
                                    <Button
                                        variant="link"
                                        className="p-0 text-decoration-none fw-bold"
                                        onClick={() => handleShowProgress(order)}
                                    >
                                        {calculateShippingProgress(order)}%
                                    </Button>
                                </td>
                                <td data-label="下单日期">{orderDate(order.receivedDate || order.createdAt)}</td>
                                <td data-label="交付日期" className={isOverdue(order) ? 'text-danger fw-bold' : ''}>
                                    {orderDate(order.dueDate)}
                                </td>
                                {operator && <td data-label="操作">{order.status !== 'CANCELLED' && <Link className="btn btn-sm btn-outline-primary text-nowrap"
                                    to={'/EZERP/Machining?order=' + encodeURIComponent(order.orderNumber)}>报工</Link>}</td>}
                                {canManageOrders && (
                                    <td data-label="操作" className="text-center">
                                        <Button
                                            variant="outline-primary"
                                            size="sm"
                                            onClick={() => onEditOrder(order.orderNumber)}
                                        >
                                            修改订单
                                        </Button>
                                    </td>
                                )}
                        </tr>
                        ))
                    )}
                </tbody>
            </Table>

            {filteredOrders.length > PAGE_SIZE && (
                <div className="d-flex justify-content-between align-items-center mt-3">
                    <span className="text-muted small">
                        第 {currentPage} / {totalPages} 页，共 {filteredOrders.length} 条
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
        </div>
    );
}
