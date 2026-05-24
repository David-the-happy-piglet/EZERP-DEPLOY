import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, Card, Row, Col, Alert, Badge, Table, Modal } from 'react-bootstrap';
import { orderService } from '../services/api';
import type { Order } from '../types';
import { useSelector } from 'react-redux';
import { hasAnyRole, Role } from '../utils/roles';
import { getOrderStatusDisplay, getPaymentStatusDisplay } from '../utils/translations';

const normalizeVersion = (value?: string) => {
    const match = String(value || 'V1').trim().match(/^v?\s*(\d+)$/i);
    return `V${Math.max(1, match ? parseInt(match[1], 10) : 1)}`;
};

export default function OrderDetails() {
    const { orderNumber } = useParams<{ orderNumber: string }>();
    const navigate = useNavigate();
    const [order, setOrder] = useState<Order | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [orderFiles, setOrderFiles] = useState<{ name: string; path: string }[]>([]);
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const canManageOrders = hasAnyRole(currentUser, Role.ADMIN, Role.MKT);

    useEffect(() => {
        fetchOrderDetails();
    }, [orderNumber]);

    const fetchOrderDetails = async () => {
        try {
            const response = await orderService.getByNumber(orderNumber!);
            const orderData = response.data as any;
            // Transform backend data to match frontend Order type
            const customer = orderData.customer || (orderData.customerId && typeof orderData.customerId === 'object' ? orderData.customerId : null);
            const transformedOrder = {
                ...orderData,
                customer: customer ? {
                    _id: customer._id || '',
                    companyName: customer.companyName || 'Unknown',
                    CompanyNickname: customer.CompanyNickname || '',
                    name: customer.name || '',
                    department: customer.department || '',
                    position: customer.position || '',
                    phone: customer.phone || '',
                    address: customer.address || ''
                } : {
                    _id: typeof orderData.customerId === 'string' ? orderData.customerId : orderData.customerId?._id || '',
                    companyName: 'Unknown',
                    CompanyNickname: '',
                    name: '',
                    department: '',
                    position: '',
                    phone: '',
                    address: ''
                }
            };
            setOrder(transformedOrder as Order);

            // Fetch order drawing/package files if exists
            if (transformedOrder.orderImage) {
                try {
                    const filesResponse = await orderService.getFiles(transformedOrder._id);
                    setOrderFiles(filesResponse.data || []);
                } catch (imgErr) {
                    console.error('Failed to fetch order files:', imgErr);
                    setOrderFiles([]);
                }
            }

            setLoading(false);
        } catch (err: any) {
            setError(err.response?.data?.message || '获取订单详情失败');
            setLoading(false);
        }
    };

    const handleDelete = async () => {
        try {
            await orderService.delete(order!._id);
            navigate('/EZERP/Orders');
        } catch (err: any) {
            setError(err.response?.data?.message || '删除订单失败');
        }
    };

    const handleEdit = () => {
        navigate(`/EZERP/Orders/${orderNumber}/edit`);
    };

    if (loading) {
        return <div className="container mt-4">加载中...</div>;
    }

    if (!order) {
        return <div className="container mt-4">未找到订单</div>;
    }

    return (
        <div className="container mt-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2>订单详情</h2>
                <div>
                    <Button variant="secondary" className="me-2" onClick={() => navigate('/EZERP/Orders')}>
                        返回订单列表
                    </Button>
                    {canManageOrders && (
                        <>
                            <Button variant="primary" className="me-2" onClick={handleEdit}>
                                编辑订单
                            </Button>
                            <Button variant="danger" onClick={() => setShowDeleteModal(true)}>
                                删除订单
                            </Button>
                        </>
                    )}
                </div>
            </div>

            {error && <Alert variant="danger">{error}</Alert>}

            <Card>
                <Card.Body>
                    <Row>
                        <Col md={6}>
                            <h5>订单信息</h5>
                            <p><strong>订单号：</strong> {order.orderNumber}</p>
                            <p><strong>状态：</strong> <Badge bg={order.status === 'COMPLETED' ? 'success' : 'primary'}>{getOrderStatusDisplay(order.status)}</Badge></p>
                            <p><strong>付款状态：</strong> <Badge bg={order.paymentStatus === 'PAID' ? 'success' : 'warning'}>{getPaymentStatusDisplay(order.paymentStatus)}</Badge></p>
                            <p><strong>下单日期：</strong> {order.receivedDate ? new Date(order.receivedDate).toLocaleDateString() : new Date(order.createdAt).toLocaleDateString()}</p>
                            <p><strong>交付日期：</strong> {new Date(order.dueDate).toLocaleDateString()}</p>
                            <p><strong>描述：</strong> {order.description}</p>
                        </Col>
                        <Col md={6}>
                            <h5>客户信息</h5>
                            <p><strong>公司：</strong> {order.customer?.companyName || 'Unknown'}</p>
                            {(order.customer as any)?.CompanyNickname && <p><strong>简称：</strong> {(order.customer as any).CompanyNickname}</p>}
                            <p><strong>联系人：</strong> {order.customer?.name || '-'}</p>
                            <p><strong>电话：</strong> {order.customer?.phone || '-'}</p>
                            <p><strong>地址：</strong> {order.customer?.address || '-'}</p>
                        </Col>
                    </Row>

                    <Row className="mt-4">
                        <Col>
                            <h5>商品明细</h5>
                            <Table striped bordered>
                                <thead>
                                    <tr>
                                        <th>商品</th>
                                        <th>图号</th>
                                        <th>版本</th>
                                        <th>数量</th>
                                        <th>单价</th>
                                        <th>小计</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {order.items.map((item, index) => (
                                        <tr key={index}>
                                            <td>{item.itemName || (typeof item.itemId === 'object' ? (item.itemId as any).name : item.itemId)}</td>
                                            <td>{item.designNumber || '-'}</td>
                                            <td>{normalizeVersion(item.version)}</td>
                                            <td>{item.quantity}</td>
                                            <td>¥{item.price.toFixed(2)}</td>
                                            <td>¥{(item.quantity * item.price).toFixed(2)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td colSpan={5} className="text-end"><strong>总金额：</strong></td>
                                        <td><strong>¥{order.totalAmount.toFixed(2)}</strong></td>
                                    </tr>
                                </tfoot>
                            </Table>
                        </Col>
                    </Row>

                    <Row className="mt-4">
                        <Col>
                            <h5>收货地址</h5>
                            <p>
                                {order.shippingAddress}
                            </p>
                        </Col>
                    </Row>

                    {orderFiles.length > 0 && (
                        <Row className="mt-4">
                            <Col>
                                <h5>订单图纸/附件</h5>
                                <div className="d-flex flex-wrap gap-2">
                                    {orderFiles.map(file => (
                                        <Button
                                            key={file.path}
                                            variant="outline-primary"
                                            as="a"
                                            href={`/files/${file.path}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            size="sm"
                                        >
                                            {file.name}
                                        </Button>
                                    ))}
                                </div>
                            </Col>
                        </Row>
                    )}

                    {order.notes && (
                        <Row className="mt-4">
                            <Col>
                                <h5>备注</h5>
                                <p>{order.notes}</p>
                            </Col>
                        </Row>
                    )}
                </Card.Body>
            </Card>

            <Modal show={showDeleteModal} onHide={() => setShowDeleteModal(false)}>
                <Modal.Header closeButton>
                    <Modal.Title>确认删除</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    确认删除订单 {order?.orderNumber} 吗？该操作不可撤销。
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowDeleteModal(false)}>
                        取消
                    </Button>
                    <Button variant="danger" onClick={handleDelete}>
                        删除
                    </Button>
                </Modal.Footer>
            </Modal>
        </div>
    );
}
