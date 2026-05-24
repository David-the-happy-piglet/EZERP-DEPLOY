import { useState, useEffect, ChangeEvent, FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button, Card, Form, Row, Col, Alert, Table, Modal, Badge } from 'react-bootstrap';
import { orderService, customerService, itemService, messageService } from '../services/api';
import type { Order, Customer, Item } from '../types';
import { useSelector } from 'react-redux';
import { hasAnyRole, Role } from '../utils/roles';

const normalizeVersion = (value?: string) => {
    const match = String(value || 'V1').trim().match(/^v?\s*(\d+)$/i);
    return `V${Math.max(1, match ? parseInt(match[1], 10) : 1)}`;
};

const shiftVersion = (value: string | undefined, delta: number) => {
    const current = parseInt(normalizeVersion(value).replace('V', ''), 10) || 1;
    return `V${Math.max(1, current + delta)}`;
};

export default function OrderEdit() {
    const { orderNumber } = useParams<{ orderNumber: string }>();
    const navigate = useNavigate();
    const [order, setOrder] = useState<Order | null>(null);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [products, setProducts] = useState<Item[]>([]); // Available products
    const [productSearchTerm, setProductSearchTerm] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [newItem, setNewItem] = useState({
        itemId: '',
        itemName: '',
        itemType: 'MATERIAL',
        designNumber: '',
        version: 'V1',
        quantity: 1,
        price: 0,
        size: '',
        standard: '',
        description: '',
        createMachiningSemiProduct: true
    });
    const [showItemModal, setShowItemModal] = useState(false);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
    const [orderFiles, setOrderFiles] = useState<{ name: string; path: string }[]>([]);
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const canManageOrders = hasAnyRole(currentUser, Role.ADMIN, Role.MKT);

    useEffect(() => {
        fetchOrderDetails();
        fetchCustomers();
        fetchProducts();
    }, [orderNumber]);

    const fetchProducts = async () => {
        try {
            const response = await itemService.getAll();
            const allItems = response.data as Item[];
            // Filter only PRODUCT type items
            setProducts(allItems.filter(item => item.type === 'PRODUCT'));
        } catch (err: any) {
            console.error('Failed to fetch products', err);
        }
    };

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
                },
                items: orderData.items.map((item: any) => ({
                    ...item,
                    itemId: typeof item.itemId === 'object' ? item.itemId._id : item.itemId,
                    itemName: item.itemName || (typeof item.itemId === 'object' ? item.itemId.name : 'Unknown Item'),
                    designNumber: item.designNumber || (typeof item.itemId === 'object' ? item.itemId.designNumber : ''),
                    version: normalizeVersion(item.version || (typeof item.itemId === 'object' ? item.itemId.version : 'V1'))
                }))
            };
            setOrder(transformedOrder as Order);

            // Fetch order drawing/package files if exists (don't block on error)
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

    const fetchCustomers = async () => {
        try {
            const response = await customerService.getAll();
            setCustomers(response.data as Customer[]);
        } catch (err: any) {
            setError(err.response?.data?.message || '获取客户列表失败');
        }
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!order) return;

        const custId = order.customer?._id || (order as any).customerId || '';
        if (!custId) {
            setError('请选择客户 (Customer is required)');
            return;
        }

        try {
            const updatePayload = {
                // Only send fields allowed by service types
                orderNumber: order.orderNumber.replace(/\s+/g, ''),
                customerId: order.customer?._id || (order as any).customerId || '',
                description: order.description,
                items: order.items.map(item => ({
                    ...item,
                    itemId: typeof item.itemId === 'object' ? (item.itemId as any)._id : item.itemId,
                    itemName: item.itemName, // Ensure itemName is sent
                    designNumber: item.designNumber,
                    version: normalizeVersion(item.version)
                })),
                totalAmount: order.items.reduce((sum, item) => sum + (item.quantity * item.price), 0),
                status: order.status,
                paymentStatus: order.paymentStatus,
                receivedDate: order.receivedDate ? new Date(order.receivedDate).toISOString() : undefined,
                dueDate: new Date(order.dueDate).toISOString(),
                shippingAddress: typeof order.shippingAddress === 'string' ? order.shippingAddress : String(order.shippingAddress),
                notes: order.notes,
                isRework: order.isRework,
                reworkReason: order.reworkReason,
                reworkOrderNumber: order.reworkOrderNumber
            };
            console.log("Submitting order update with payload:", updatePayload);
            await orderService.update(order._id, updatePayload);

            // Create message notification
            try {
                await messageService.create({
                    messageType: 'order update',
                    messageTitle: '订单更新通知',
                    messageContent: `${currentUser?.username || '用户'} 更新了订单信息`,
                    postedBy: currentUser?.username || '系统',
                    orderRelated: true,
                    orderNumber: orderNumber || ''
                });
            } catch (msgErr) {
                console.error('Failed to create message notification:', msgErr);
            }

            navigate(`/EZERP/Orders/${orderNumber}`);
        } catch (err: any) {
            setError(err.response?.data?.message || '更新订单失败');
        }
    };

    const handleItemChange = (index: number, field: string, value: string | number) => {
        if (!order) return;
        const updatedItems = [...order.items];
        updatedItems[index] = {
            ...updatedItems[index],
            [field]: value
        };
        setOrder({
            ...order,
            items: updatedItems,
            totalAmount: updatedItems.reduce((sum, item) => sum + (item.quantity * item.price), 0)
        });
    };

    const handleItemVersionShift = (index: number, delta: number) => {
        if (!order) return;
        handleItemChange(index, 'version', shiftVersion(order.items[index].version, delta));
    };

    const handleAddProductToOrder = (product: Item) => {
        if (!order) return;

        const currentItems = [...order.items];
        const existingItemIndex = currentItems.findIndex(item => {
            const currentId = typeof item.itemId === 'object' ? (item.itemId as any)._id : item.itemId;
            return currentId === product._id;
        });

        if (existingItemIndex !== -1) {
            // Item exists, increment quantity
            currentItems[existingItemIndex] = {
                ...currentItems[existingItemIndex],
                quantity: currentItems[existingItemIndex].quantity + 1
            };
        } else {
            // Add new item
            currentItems.push({
                itemId: product._id,
                itemName: product.name,
                designNumber: product.designNumber || '',
                version: normalizeVersion(product.version),
                quantity: 1,
                price: 0 // Default to 0, user edits later
            });
        }

        const totalAmount = currentItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);

        setOrder({
            ...order,
            items: currentItems,
            totalAmount
        });
    };

    const handleCreateItem = async () => {
        if (!newItem.itemName || !newItem.itemType) {
            setError('请填写商品名称和类型');
            return;
        }
        if (newItem.itemType !== 'MATERIAL' && !newItem.designNumber) {
            setError('非原料商品必须填写图号');
            return;
        }

        if (newItem.itemType === 'PRODUCT' && !newItem.standard) {
            setError('产品类型必须填写标准');
            return;
        }

        if (!order) return;

        try {
            const itemData = {
                name: newItem.itemName,
                type: newItem.itemType,
                designNumber: newItem.designNumber,
                version: normalizeVersion(newItem.version),
                quantity: 0, // Default quantity as per schema
                size: newItem.size,
                standard: newItem.standard,
                description: newItem.description,
                createMachiningSemiProduct: newItem.createMachiningSemiProduct
            };

            let createdItemsList: any[] = [];

            if (newItem.itemType === 'PRODUCT') {
                // Create PRODUCT item
                const productItem = await itemService.create({
                    ...itemData,
                    type: 'PRODUCT'
                });

                createdItemsList = [productItem.data];
            } else {
                const createdItem = await itemService.create(itemData);
                createdItemsList = [createdItem.data];
            }

            // Add created items to order items (if they match the type we wanted)
            const itemsToAdd = createdItemsList.filter(item => item.type === newItem.itemType);
            const newOrderItems = itemsToAdd.map(createdItem => ({
                itemId: createdItem._id,
                itemName: createdItem.name,
                designNumber: createdItem.designNumber || '',
                version: normalizeVersion(createdItem.version),
                quantity: 1,
                price: 0
            }));

            const updatedItems = [...order.items, ...newOrderItems];
            const totalAmount = updatedItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);

            setOrder({
                ...order,
                items: updatedItems,
                totalAmount
            });

            // Refresh products list
            fetchProducts();

            setShowItemModal(false);
            setNewItem({
                itemId: '',
                itemName: '',
                itemType: 'MATERIAL',
                designNumber: '',
                version: 'V1',
                quantity: 1,
                price: 0,
                size: '',
                standard: '',
                description: '',
                createMachiningSemiProduct: true
            });
        } catch (err: any) {
            setError(err.response?.data?.message || '创建商品失败');
        }
    };

    const handleCustomerSelect = (customerId: string) => {
        if (!order) return;
        const selectedCustomer = customers.find(c => c._id === customerId);
        if (selectedCustomer) {
                setOrder({
                    ...order,
                    customer: selectedCustomer,
                    shippingAddress: selectedCustomer.address || ''
                });
        }
    };

    const handleAddressChange = (value: string) => {
        if (!order) return;
        setOrder({
            ...order,
            shippingAddress: value
        });
    };

    const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setSelectedImageFile(file);
        }
    };

    const handleImageUpload = async () => {
        if (!selectedImageFile || !order) return;

        setUploadingImage(true);
        setError(null);

        try {
            const uploadResponse = await orderService.uploadImage(order._id, selectedImageFile);
            setOrder({ ...order, orderImage: (uploadResponse.data as any).orderImage } as any);
            setSelectedImageFile(null);
            try {
                const filesResponse = await orderService.getFiles(order._id);
                setOrderFiles(filesResponse.data || []);
            } catch (imgErr) {
                console.error('Failed to refresh order files:', imgErr);
            }
        } catch (err: any) {
            setError(err.response?.data?.message || '上传订单图纸失败');
        } finally {
            setUploadingImage(false);
        }
    };

    if (loading) {
        return <div className="container mt-4">加载中...</div>;
    }

    if (!order) {
        return <div className="container mt-4">未找到订单</div>;
    }

    if (!canManageOrders) {
        return <div className="container mt-4">您没有权限编辑订单</div>;
    }

    return (
        <div className="container mt-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2>编辑订单</h2>
                <Button variant="secondary" onClick={() => navigate(`/EZERP/Orders/${orderNumber}`)}>
                    返回订单详情
                </Button>
            </div>

            {error && <Alert variant="danger">{error}</Alert>}

            <Card>
                <Card.Body>
                    <Form onSubmit={handleSubmit}>
                        <Row>
                            <Col md={4}>
                                <Form.Group className="mb-3">
                                    <Form.Label>订单号</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={order.orderNumber}
                                        readOnly
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={4}>
                                <Form.Group className="mb-3">
                                    <Form.Label>下单日期</Form.Label>
                                    <Form.Control
                                        type="date"
                                        value={order.receivedDate ? new Date(order.receivedDate).toISOString().split('T')[0] : ''}
                                        onChange={(e) => setOrder({ ...order, receivedDate: e.target.value })}
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={4}>
                                <Form.Group className="mb-3">
                                    <Form.Label>交付日期</Form.Label>
                                    <Form.Control
                                        type="date"
                                        value={new Date(order.dueDate).toISOString().split('T')[0]}
                                        onChange={(e) => setOrder({ ...order, dueDate: e.target.value })}
                                        required
                                    />
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>状态</Form.Label>
                                    <Form.Select
                                        value={order.status}
                                        onChange={(e) => setOrder({ ...order, status: e.target.value as Order['status'] })}
                                    >
                                        <option value="BIDDING">投标中</option>
                                        <option value="PENDING">待处理</option>
                                        <option value="PROCESSING">处理中</option>
                                        <option value="SHIPPED">已发货</option>
                                        <option value="CANCELLED">已取消</option>
                                        <option value="COMPLETED">已完成</option>
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>付款状态</Form.Label>
                                    <Form.Select
                                        value={order.paymentStatus}
                                        onChange={(e) => setOrder({ ...order, paymentStatus: e.target.value as Order['paymentStatus'] })}
                                    >
                                        <option value="PENDING">待支付</option>
                                        <option value="PAID">已支付</option>
                                        <option value="FAILED">失败</option>
                                        <option value="REFUNDED">已退款</option>
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>客户</Form.Label>
                                    <Form.Select
                                        value={order.customer?._id || ''}
                                        onChange={(e) => handleCustomerSelect(e.target.value)}
                                    >
                                        <option value="">选择客户</option>
                                        {customers.map((customer) => (
                                            <option key={customer._id} value={customer._id}>
                                                {customer.CompanyNickname ? `${customer.CompanyNickname} (${customer.companyName})` : customer.companyName} - {customer.name}
                                            </option>
                                        ))}
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row>
                            <Col md={12}>
                                <Form.Group className="mb-3">
                                    <Form.Label>收货地址</Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={3}
                                        value={typeof order.shippingAddress === 'string' ? order.shippingAddress : ''}
                                        onChange={(e) => handleAddressChange(e.target.value)}
                                        placeholder="请输入完整的收货地址"
                                    />
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row className="mt-4">
                            <Col>
                                <h5>商品明细</h5>

                                {/* Existing Product List (Same as OrderCreate) */}
                                <Card className="mb-3">
                                    <Card.Header className="d-flex justify-content-between align-items-center">
                                        <h6 className="mb-0">现有产品列表</h6>
                                        <div className="d-flex gap-2">
                                            <Form.Control
                                                type="text"
                                                placeholder="搜索产品..."
                                                size="sm"
                                                value={productSearchTerm}
                                                onChange={(e) => setProductSearchTerm(e.target.value)}
                                                style={{ width: '200px' }}
                                            />
                                            <Button variant="success" size="sm" onClick={() => setShowItemModal(true)}>
                                                + 创建新产品
                                            </Button>
                                        </div>
                                    </Card.Header>
                                    <Card.Body>
                                        <div style={{ maxHeight: '300px', overflowY: 'auto' }}>
                                            <Table striped bordered hover size="sm">
                                                <thead style={{ position: 'sticky', top: 0, backgroundColor: 'white', zIndex: 1 }}>
                                                    <tr>
                                                        <th>名称</th>
                                                        <th>图号</th>
                                                        <th>版本</th>
                                                        <th>规格</th>
                                                        <th>标准</th>
                                                        <th>库存</th>
                                                        <th>操作</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {products.filter(p => {
                                                        const term = productSearchTerm.toLowerCase();
                                                        return p.name.toLowerCase().includes(term) ||
                                                            (p.designNumber || '').toLowerCase().includes(term) ||
                                                            normalizeVersion(p.version).toLowerCase().includes(term);
                                                    }).map(product => (
                                                        <tr key={product._id}>
                                                            <td>{product.name}</td>
                                                            <td>{product.designNumber || '-'}</td>
                                                            <td>{normalizeVersion(product.version)}</td>
                                                            <td>{product.size || '-'}</td>
                                                            <td>{product.standard || '-'}</td>
                                                            <td>{product.quantity}</td>
                                                            <td>
                                                                <Button
                                                                    variant="outline-success"
                                                                    size="sm"
                                                                    onClick={() => handleAddProductToOrder(product)}
                                                                >
                                                                    加入订单
                                                                </Button>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                    {products.filter(p => {
                                                        const term = productSearchTerm.toLowerCase();
                                                        return p.name.toLowerCase().includes(term) ||
                                                            (p.designNumber || '').toLowerCase().includes(term) ||
                                                            normalizeVersion(p.version).toLowerCase().includes(term);
                                                    }).length === 0 && (
                                                        <tr><td colSpan={7} className="text-center">暂无产品数据</td></tr>
                                                    )}
                                                </tbody>
                                            </Table>
                                        </div>
                                        </Card.Body>
                                    </Card>

                                {/* Order Items Table */}
                                <Table striped bordered>
                                    <thead>
                                        <tr>
                                            <th>商品名称</th>
                                            <th>图号</th>
                                            <th>版本</th>
                                            <th>数量</th>
                                            <th>单价</th>
                                            <th>小计</th>
                                            <th>操作</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {order.items.map((item, index) => (
                                            <tr key={index}>
                                                <td>
                                                    <Form.Control
                                                        type="text"
                                                        value={item.itemName}
                                                        readOnly
                                                    />
                                                </td>
                                                <td>
                                                    <Form.Control
                                                        type="text"
                                                        value={item.designNumber}
                                                        readOnly
                                                    />
                                                </td>
                                                <td>
                                                    <div className="d-flex align-items-center gap-1">
                                                        <Button
                                                            variant="outline-secondary"
                                                            size="sm"
                                                            onClick={() => handleItemVersionShift(index, -1)}
                                                        >
                                                            -
                                                        </Button>
                                                        <Badge bg="secondary">{normalizeVersion(item.version)}</Badge>
                                                        <Button
                                                            variant="outline-secondary"
                                                            size="sm"
                                                            onClick={() => handleItemVersionShift(index, 1)}
                                                        >
                                                            +
                                                        </Button>
                                                    </div>
                                                </td>
                                                <td>
                                                    <Form.Control
                                                        type="number"
                                                        min="1"
                                                        value={item.quantity}
                                                        onChange={(e) => handleItemChange(index, 'quantity', parseInt(e.target.value))}
                                                    />
                                                </td>
                                                <td>
                                                    <Form.Control
                                                        type="number"
                                                        min="0"
                                                        step="0.01"
                                                        value={item.price}
                                                        onChange={(e) => handleItemChange(index, 'price', parseFloat(e.target.value))}
                                                    />
                                                </td>
                                                <td>¥{(item.quantity * item.price).toFixed(2)}</td>
                                                <td>
                                                    <Button
                                                        variant="outline-danger"
                                                        size="sm"
                                                        onClick={() => {
                                                            const updatedItems = order.items.filter((_, i) => i !== index);
                                                            const totalAmount = updatedItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);
                                                            setOrder({ ...order, items: updatedItems, totalAmount });
                                                        }}
                                                    >
                                                        移除
                                                    </Button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr>
                                            <td colSpan={5} className="text-end"><strong>总金额：</strong></td>
                                            <td colSpan={2}><strong>¥{order.totalAmount.toFixed(2)}</strong></td>
                                        </tr>
                                    </tfoot>
                                </Table>
                            </Col>
                        </Row>

                        <Row className="mt-4">
                            <Col>
                                <Form.Group className="mb-3">
                                    <Form.Label>备注</Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={3}
                                        value={order.notes || ''}
                                        onChange={(e) => setOrder({ ...order, notes: e.target.value })}
                                    />
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row className="mt-4">
                            <Col>
                                <Form.Group className="mb-3">
                                    <Form.Label>订单图纸/附件</Form.Label>
                                    <div>
                                        {orderFiles.length > 0 && (
                                            <div className="mb-2 d-flex flex-wrap gap-2">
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
                                        )}
                                        <div className="d-flex gap-2 align-items-end">
                                            <Form.Control
                                                type="file"
                                                onChange={handleImageSelect}
                                                disabled={uploadingImage}
                                                style={{ flex: 1 }}
                                            />
                                            {selectedImageFile && (
                                                <Button
                                                    variant="primary"
                                                    onClick={handleImageUpload}
                                                disabled={uploadingImage}
                                            >
                                                    {uploadingImage ? '上传中...' : '上传订单图纸'}
                                                </Button>
                                            )}
                                        </div>
                                        {selectedImageFile && (
                                            <small className="text-muted mt-1 d-block">
                                                已选择: {selectedImageFile.name}
                                            </small>
                                        )}
                                    </div>
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row className="mt-4">
                            <Col>
                                <Button type="submit" variant="primary">
                                    保存修改
                                </Button>
                            </Col>
                        </Row>
                    </Form>
                </Card.Body>
            </Card>

            {/* Item Creation/Edit Modal */}
            <Modal show={showItemModal} onHide={() => setShowItemModal(false)} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>创建新商品</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form>
                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>图号 {newItem.itemType !== 'MATERIAL' ? '*' : ''}</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={newItem.designNumber}
                                        onChange={(e) => setNewItem({ ...newItem, designNumber: e.target.value })}
                                        placeholder="输入图号"
                                        required={newItem.itemType !== 'MATERIAL'}
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>版本</Form.Label>
                                    <div className="d-flex align-items-center gap-2">
                                        <Button
                                            variant="outline-secondary"
                                            size="sm"
                                            onClick={() => setNewItem({ ...newItem, version: shiftVersion(newItem.version, -1) })}
                                        >
                                            -
                                        </Button>
                                        <Form.Control
                                            type="text"
                                            value={normalizeVersion(newItem.version)}
                                            onChange={(e) => setNewItem({ ...newItem, version: normalizeVersion(e.target.value) })}
                                        />
                                        <Button
                                            variant="outline-secondary"
                                            size="sm"
                                            onClick={() => setNewItem({ ...newItem, version: shiftVersion(newItem.version, 1) })}
                                        >
                                            +
                                        </Button>
                                    </div>
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>商品名称*</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={newItem.itemName}
                                        onChange={(e) => setNewItem({ ...newItem, itemName: e.target.value })}
                                        placeholder="输入商品名称"
                                        required
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>商品类型*</Form.Label>
                                    <Form.Select
                                        value={newItem.itemType}
                                        onChange={(e) => setNewItem({ ...newItem, itemType: e.target.value })}
                                        required
                                    >
                                        <option value="MATERIAL">原料</option>
                                        <option value="PRODUCT">产品</option>
                                        <option value="CUTTING_SEMI_PRODUCT">线切割半成品</option>
                                        <option value="SEMI_PRODUCT">机加工半成品</option>
                                        <option value="DEFECTIVE_PRODUCT">不合格品</option>
                                        <option value="RESERVED_PRODUCT">备品</option>
                                        <option value="OTHER">其他</option>
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                        </Row>

                        {newItem.itemType === 'PRODUCT' && (
                            <Form.Group className="mb-3">
                                <Form.Check
                                    type="checkbox"
                                    label="有机加工半成品"
                                    checked={newItem.createMachiningSemiProduct}
                                    onChange={(e) => setNewItem({ ...newItem, createMachiningSemiProduct: e.target.checked })}
                                />
                            </Form.Group>
                        )}

                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>尺寸</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={newItem.size}
                                        onChange={(e) => setNewItem({ ...newItem, size: e.target.value })}
                                        placeholder="输入尺寸信息"
                                        required={newItem.itemType === 'PRODUCT' || newItem.itemType === 'SEMI_PRODUCT'}
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>标准</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={newItem.standard}
                                        onChange={(e) => setNewItem({ ...newItem, standard: e.target.value })}
                                        placeholder="输入标准信息"
                                        required={newItem.itemType === 'PRODUCT'}
                                    />
                                </Form.Group>
                            </Col>
                        </Row>

                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>数量</Form.Label>
                                    <Form.Control
                                        type="number"
                                        min="0"
                                        value={newItem.quantity}
                                        onChange={(e) => setNewItem({ ...newItem, quantity: parseInt(e.target.value) })}
                                        placeholder="数据库默认数量"
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Label>单价</Form.Label>
                                    <Form.Control
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={newItem.price}
                                        onChange={(e) => setNewItem({ ...newItem, price: parseFloat(e.target.value) })}
                                        placeholder="数据库默认价格"
                                    />
                                </Form.Group>
                            </Col>
                        </Row>

                        <Form.Group className="mb-3">
                            <Form.Label>描述</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={3}
                                value={newItem.description}
                                onChange={(e) => setNewItem({ ...newItem, description: e.target.value })}
                                placeholder="输入商品描述"
                            />
                        </Form.Group>

                    </Form>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowItemModal(false)}>
                        取消
                    </Button>
                    <Button
                        variant="primary"
                        onClick={handleCreateItem}
                        disabled={!newItem.itemName || !newItem.itemType}
                    >
                        创建商品
                    </Button>
                </Modal.Footer>
            </Modal>
        </div>
    );
}
