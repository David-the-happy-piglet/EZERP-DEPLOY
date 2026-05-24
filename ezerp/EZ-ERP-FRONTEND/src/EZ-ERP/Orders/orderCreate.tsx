import { useState, useEffect, ChangeEvent, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Form, Card, Row, Col, Alert, Table, Modal, Badge } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { orderService, customerService, itemService, messageService } from '../services/api';
import type { Order, Customer, Item } from '../types';

const getItemTypeLabel = (type: string) => {
    const typeMap: { [key: string]: string } = {
        'MATERIAL': '材料',
        'PRODUCT': '产品',
        'SEMI_PRODUCT': '半成品'
    };
    return typeMap[type] || type;
};

const normalizeVersion = (value?: string) => {
    const match = String(value || 'V1').trim().match(/^v?\s*(\d+)$/i);
    return `V${Math.max(1, match ? parseInt(match[1], 10) : 1)}`;
};

const shiftVersion = (value: string | undefined, delta: number) => {
    const current = parseInt(normalizeVersion(value).replace('V', ''), 10) || 1;
    return `V${Math.max(1, current + delta)}`;
};

export default function OrderCreate() {
    const navigate = useNavigate();
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [products, setProducts] = useState<Item[]>([]); // Available products
    const [productSearchTerm, setProductSearchTerm] = useState('');
    const [filteredCustomers, setFilteredCustomers] = useState<Customer[]>([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [formData, setFormData] = useState({
        orderNumber: '',
        customerId: '',
        description: '',
        items: [] as Array<{
            itemId: string;
            itemName?: string;
            itemType?: string;
            designNumber: string;
            version: string;
            quantity: number;
            price: number;
        }>,
        totalAmount: 0,
        status: 'PENDING' as Order['status'],
        paymentStatus: 'PENDING' as 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED',
        shippingAddress: '',
        receivedDate: new Date().toISOString().split('T')[0],
        dueDate: new Date().toISOString().split('T')[0],
        notes: '',
        isRework: false,
        reworkReason: '',
        reworkOrderNumber: '',
        orderImage: ''
    });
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
    const [orderImagePreview, setOrderImagePreview] = useState<string | null>(null);
    const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);

    useEffect(() => {
        fetchCustomers();
        fetchProducts();
    }, []);

    // Check if user has permission to create orders
    const canCreateOrder = currentUser && ['ADMIN', 'MKT', 'PMANAGER'].includes(currentUser.role);

    useEffect(() => {
        if (searchTerm.trim() === '') {
            setFilteredCustomers(customers);
        } else {
            const term = searchTerm.toLowerCase();
            const filtered = customers.filter(customer =>
                customer.companyName.toLowerCase().includes(term) ||
                (customer as any).CompanyNickname?.toLowerCase().includes(term)
            );
            setFilteredCustomers(filtered);
        }
    }, [searchTerm, customers]);

    const fetchCustomers = async () => {
        try {
            const response = await customerService.getAll();
            setCustomers(response.data as Customer[]);
            setFilteredCustomers(response.data as Customer[]);
            setLoading(false);
        } catch (err: any) {
            setError(err.response?.data?.message || '获取客户列表失败');
            setLoading(false);
        }
    };

    const fetchProducts = async () => {
        try {
            const response = await itemService.getAll();
            const allItems = response.data as Item[];
            // Filter only PRODUCT type items
            setProducts(allItems.filter(item => item.type === 'PRODUCT'));
        } catch (err: any) {
            console.error('Failed to fetch products', err);
            // Don't block main loading, just log
        }
    };

    const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setSelectedImageFile(file);
            setOrderImagePreview(URL.createObjectURL(file));
        }
    };

    const handleSubmit = async (e: FormEvent) => {
        e.preventDefault();
        if (!formData.orderNumber || !formData.customerId || !formData.items || formData.items.length === 0 || !formData.dueDate || !formData.shippingAddress) {
            setError('请填写所有必填项并至少添加一件商品');
            return;
        }
        try {
            const orderData = {
                orderNumber: formData.orderNumber.replace(/\s+/g, ''),
                customerId: formData.customerId,
                description: formData.description,
                items: formData.items.map(item => ({
                    ...item,
                    itemName: item.itemName || ''
                })),
                totalAmount: formData.totalAmount,
                status: formData.status,
                paymentStatus: formData.paymentStatus,
                shippingAddress: formData.shippingAddress,
                receivedDate: formData.receivedDate ? new Date(formData.receivedDate).toISOString() : undefined,
                dueDate: new Date(formData.dueDate).toISOString(),
                notes: formData.notes,
                isRework: formData.isRework,
                reworkReason: formData.reworkReason,
                reworkOrderNumber: formData.reworkOrderNumber,
                orderImage: formData.orderImage
            };

            setUploadingImage(true);
            const createdOrder = await orderService.create(orderData);
            const newOrder = createdOrder.data as any;

            // Create message notification
            try {
                await messageService.create({
                    messageType: 'new order',
                    messageTitle: '新建订单通知',
                    messageContent: `${currentUser?.username || '用户'} 创建了新订单: ${orderData.orderNumber}`,
                    postedBy: currentUser?.username || '系统',
                    orderRelated: true,
                    orderNumber: orderData.orderNumber
                });
            } catch (msgErr) {
                console.error('Failed to create message notification:', msgErr);
            }

            // Upload image if selected
            if (selectedImageFile) {
                try {
                    const orderId = newOrder._id;
                    await orderService.uploadImage(orderId, selectedImageFile);
                    // Image uploaded successfully
                } catch (uploadErr: any) {
                    console.error('Failed to upload image:', uploadErr);
                    setError('订单创建成功，但上传报价单失败: ' + (uploadErr.response?.data?.message || uploadErr.message));
                    setUploadingImage(false);
                    return;
                }
            }

            setUploadingImage(false);
            navigate('/EZERP/Orders');
        } catch (err: any) {
            setError(err.response?.data?.message || '创建订单失败');
            setUploadingImage(false);
        }
    };

    const handleCustomerSelect = (customerId: string) => {
        const selectedCustomer = customers.find(c => c._id === customerId);
        if (!selectedCustomer) {
            return;
        }

        setFormData(prev => ({
            ...prev,
            customerId: selectedCustomer._id,
            shippingAddress: selectedCustomer.address || ''
        }));
    };

    const handleAddProductToOrder = (product: Item) => {
        const existingItemIndex = formData.items.findIndex(item => item.itemId === product._id);

        if (existingItemIndex !== -1) {
            // Item exists, increment quantity
            const updatedItems = [...formData.items];
            updatedItems[existingItemIndex] = {
                ...updatedItems[existingItemIndex],
                quantity: updatedItems[existingItemIndex].quantity + 1
            };
            const totalAmount = updatedItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);

            setFormData(prev => ({
                ...prev,
                items: updatedItems,
                totalAmount
            }));
        } else {
            const updatedItems = [...formData.items, {
                itemId: product._id,
                itemName: product.name,
                itemType: product.type,
                designNumber: product.designNumber || '',
                version: normalizeVersion(product.version),
                quantity: 1,
                price: 0 // Default to 0, user edits later
            }];

            setFormData(prev => ({
                ...prev,
                items: updatedItems
            }));
        }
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
                // Create both PRODUCT and SEMI_PRODUCT items
                const productItem = await itemService.create({
                    ...itemData,
                    type: 'PRODUCT'
                });



                createdItemsList = [productItem.data];
            } else {
                const createdItem = await itemService.create(itemData);
                createdItemsList = [createdItem.data];
            }

            // Add created items to order items
            // Filter to only add the item matching the requested type (e.g., don't add SEMI_PRODUCT to order if PRODUCT was requested)
            const itemsToAdd = createdItemsList.filter(item => item.type === newItem.itemType);

            const newOrderItems = itemsToAdd.map(createdItem => ({
                itemId: createdItem._id,
                itemName: createdItem.name,
                itemType: createdItem.type,
                designNumber: createdItem.designNumber || '',
                version: normalizeVersion(createdItem.version),
                quantity: 1, // Default quantity for order item
                price: 0 // Default price for order item
            }));
            const updatedItems = [...formData.items, ...newOrderItems];
            const totalAmount = updatedItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);

            setFormData(prev => ({
                ...prev,
                items: updatedItems,
                totalAmount
            }));

            // Refresh products list to include the new item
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

    const handleUpdateItemQuantity = (index: number, newQuantity: number) => {
        if (newQuantity < 1) {
            return; // 数量不能小于1
        }
        const updatedItems = [...formData.items];
        updatedItems[index] = {
            ...updatedItems[index],
            quantity: newQuantity
        };
        const totalAmount = updatedItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);

        setFormData(prev => ({
            ...prev,
            items: updatedItems,
            totalAmount
        }));
    };

    const handleUpdateItemPrice = (index: number, newPrice: number) => {
        if (newPrice < 0) return;
        const updatedItems = [...formData.items];
        updatedItems[index] = {
            ...updatedItems[index],
            price: newPrice
        };
        const totalAmount = updatedItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);

        setFormData(prev => ({
            ...prev,
            items: updatedItems,
            totalAmount
        }));
    };

    const handleUpdateItemVersion = (index: number, delta: number) => {
        const updatedItems = [...formData.items];
        updatedItems[index] = {
            ...updatedItems[index],
            version: shiftVersion(updatedItems[index].version, delta)
        };
        setFormData(prev => ({
            ...prev,
            items: updatedItems
        }));
    };

    const handleRemoveItem = (index: number) => {
        const updatedItems = [...formData.items];
        updatedItems.splice(index, 1);
        const totalAmount = updatedItems.reduce((sum, item) => sum + (item.quantity * item.price), 0);

        setFormData(prev => ({
            ...prev,
            items: updatedItems,
            totalAmount
        }));
    };

    if (loading) {
        return <div className="container mt-4">加载中...</div>;
    }

    // Show access denied message if user doesn't have permission
    if (!canCreateOrder) {
        return (
            <div className="container mt-4">
                <div className="d-flex justify-content-between align-items-center mb-4">
                    <h2>新建订单</h2>
                    <Button variant="secondary" onClick={() => navigate('/EZERP/Orders')}>
                        返回订单列表
                    </Button>
                </div>
                <Card>
                    <Card.Body className="text-center">
                        <Alert variant="warning">
                            <h4>权限不足</h4>
                            <p>只有 ADMIN、MKT 和 PMANAGER 角色可以创建订单</p>
                            <p className="text-muted">当前用户角色: {currentUser?.role || '未登录'}</p>
                        </Alert>
                    </Card.Body>
                </Card>
            </div>
        );
    }

    return (
        <div className="container mt-4">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h2>新建订单</h2>
                <Button variant="secondary" onClick={() => navigate('/EZERP/Orders')}>
                    返回订单列表
                </Button>
            </div>

            {error && <Alert variant="danger">{error}</Alert>}

            <Card>
                <Card.Body>
                    <Form onSubmit={handleSubmit}>
                        <Row>
                            <Col md={4}>
                                <Form.Group className="mb-3">
                                    <Form.Label>订单号*</Form.Label>
                                    <Form.Control
                                        type="text"
                                        value={formData.orderNumber}
                                        onChange={(e) => setFormData({ ...formData, orderNumber: e.target.value })}
                                        placeholder="请输入订单号"
                                        required
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={4}>
                                <Form.Group className="mb-3">
                                    <Form.Label>下单日期</Form.Label>
                                    <Form.Control
                                        type="date"
                                        value={formData.receivedDate}
                                        onChange={(e) => setFormData({ ...formData, receivedDate: e.target.value })}
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={4}>
                                <Form.Group className="mb-3">
                                    <Form.Label>交付日期</Form.Label>
                                    <Form.Control
                                        type="date"
                                        value={formData.dueDate}
                                        onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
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
                                        value={formData.status}
                                        onChange={(e) => setFormData({ ...formData, status: e.target.value as Order['status'] })}
                                    >
                                        <option value="">选择状态</option>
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
                                        value={formData.paymentStatus}
                                        onChange={(e) => setFormData({ ...formData, paymentStatus: e.target.value as Order['paymentStatus'] })}
                                    >
                                        <option value="PENDING">待支付</option>
                                        <option value="PAID">已支付</option>
                                        <option value="FAILED">失败</option>
                                        <option value="REFUNDED">已退款</option>
                                    </Form.Select>
                                </Form.Group>
                            </Col>
                        </Row>

                        <Form.Group className="mb-3">
                            <Form.Label>描述</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={3}
                                value={formData.description}
                                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                required
                            />
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>备注</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={2}
                                value={formData.notes}
                                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                placeholder="可选备注信息"
                            />
                        </Form.Group>

                        <Row>
                            <Col md={6}>
                                <Form.Group className="mb-3">
                                    <Form.Check
                                        type="checkbox"
                                        label="返工订单"
                                        checked={formData.isRework}
                                        onChange={(e) => setFormData({ ...formData, isRework: e.target.checked })}
                                    />
                                </Form.Group>
                            </Col>
                            <Col md={6}>
                                {formData.isRework && (
                                    <Form.Group className="mb-3">
                                        <Form.Label>返工原因</Form.Label>
                                        <Form.Control
                                            type="text"
                                            value={formData.reworkReason}
                                            onChange={(e) => setFormData({ ...formData, reworkReason: e.target.value })}
                                            placeholder="请输入返工原因"
                                        />
                                    </Form.Group>
                                )}
                            </Col>
                        </Row>

                        {formData.isRework && (
                            <Form.Group className="mb-3">
                                <Form.Label>原订单号</Form.Label>
                                <Form.Control
                                    type="text"
                                    value={formData.reworkOrderNumber}
                                    onChange={(e) => setFormData({ ...formData, reworkOrderNumber: e.target.value })}
                                    placeholder="请输入原订单号"
                                />
                            </Form.Group>
                        )}

                        <Form.Group className="mb-3">
                            <Form.Label>订单图纸/附件</Form.Label>
                            <div>
                                <Form.Control
                                    type="file"
                                    onChange={handleImageSelect}
                                    disabled={uploadingImage}
                                />
                                {orderImagePreview && (
                                    <div className="mt-2">
                                        <small className="text-muted">已选择文件: {selectedImageFile?.name}</small>
                                    </div>
                                )}
                            </div>
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>客户</Form.Label>
                            <Form.Control
                                type="text"
                                placeholder="搜索客户..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                            <Form.Select
                                className="mt-2"
                                value={formData.customerId}
                                onChange={(e) => handleCustomerSelect(e.target.value)}
                                required
                            >
                                <option value="">选择客户</option>
                                {filteredCustomers.map(customer => (
                                    <option key={customer._id} value={customer._id}>
                                        {customer.CompanyNickname ? `${customer.CompanyNickname} (${customer.companyName})` : customer.companyName}
                                    </option>
                                ))}
                            </Form.Select>
                        </Form.Group>

                        <Row>
                            <Col md={12}>
                                <Form.Group className="mb-3">
                                    <Form.Label>收货地址*</Form.Label>
                                    <Form.Control
                                        as="textarea"
                                        rows={3}
                                        value={formData.shippingAddress}
                                        onChange={(e) => setFormData({ ...formData, shippingAddress: e.target.value })}
                                        placeholder="请输入完整的收货地址"
                                        required
                                    />
                                </Form.Group>
                            </Col>
                        </Row>

                        {/* Product Selection Table */}
                        <Card className="mb-3">
                            <Card.Header className="d-flex justify-content-between align-items-center">
                                <h5 className="mb-0">现有产品列表</h5>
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

                        <h4 className="mt-4">商品明细</h4>

                        {formData.items && formData.items.length > 0 && (
                            <Table striped bordered hover className="mt-3">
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
                                    {formData.items.map((item, index) => (
                                        <tr key={index}>
                                            <td>
                                                {item.itemName || '未知商品'}
                                                {item.itemType && ` (${getItemTypeLabel(item.itemType)})`}
                                            </td>
                                            <td>{item.designNumber || '-'}</td>
                                            <td>
                                                <div className="d-flex align-items-center gap-1">
                                                    <Button
                                                        variant="outline-secondary"
                                                        size="sm"
                                                        onClick={() => handleUpdateItemVersion(index, -1)}
                                                    >
                                                        -
                                                    </Button>
                                                    <Badge bg="secondary">{normalizeVersion(item.version)}</Badge>
                                                    <Button
                                                        variant="outline-secondary"
                                                        size="sm"
                                                        onClick={() => handleUpdateItemVersion(index, 1)}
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
                                                    onChange={(e) => {
                                                        const newQuantity = parseInt(e.target.value) || 1;
                                                        handleUpdateItemQuantity(index, newQuantity);
                                                    }}
                                                    style={{ width: '80px' }}
                                                />
                                            </td>
                                            <td>
                                                <Form.Control
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={item.price}
                                                    onChange={(e) => {
                                                        const newPrice = parseFloat(e.target.value);
                                                        if (!isNaN(newPrice)) {
                                                            handleUpdateItemPrice(index, newPrice);
                                                        }
                                                    }}
                                                    style={{ width: '100px' }}
                                                />
                                            </td>
                                            <td>¥{(item.quantity * item.price).toFixed(2)}</td>
                                            <td>
                                                <Button
                                                    variant="danger"
                                                    size="sm"
                                                    onClick={() => handleRemoveItem(index)}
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
                                        <td colSpan={2}><strong>¥{formData.totalAmount?.toFixed(2)}</strong></td>
                                    </tr>
                                </tfoot>
                            </Table>
                        )}

                        <div className="d-flex justify-content-end mt-4">
                            <Button variant="primary" type="submit">
                                创建订单
                            </Button>
                        </div>
                    </Form>
                </Card.Body>
            </Card>

            {/* Item Creation Modal */}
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
                        </Row>

                        <Row>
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
                        </Row>

                        <Row>
                            <Col md={12}>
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
