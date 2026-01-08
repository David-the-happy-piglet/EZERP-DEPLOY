import { useState, useEffect } from 'react';
import { Card, Button, Form, Alert, Spinner, Table, Container } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { inventoryRecordService, itemService, orderService, messageService } from '../services/api';
import type { Order, Item } from '../types';

interface OrderShippingProps {
    onBack: () => void;
}

interface ShippingItem {
    itemId: string;
    itemName: string;
    designNumber: string;
    totalQuantity: number;
    alreadyDispatched: number;
    currentShipping: number;
    currentStock: number;
}

export default function OrderShipping({ onBack }: OrderShippingProps) {
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [processingOrders, setProcessingOrders] = useState<Order[]>([]);
    const [selectedOrderId, setSelectedOrderId] = useState<string>('');
    const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
    const [shippingItems, setShippingItems] = useState<ShippingItem[]>([]);
    const [description, setDescription] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);

    useEffect(() => {
        fetchProcessingOrders();
    }, []);

    const fetchProcessingOrders = async () => {
        try {
            setLoading(true);
            const response = await orderService.getProcessing();
            const transformedOrders = (response.data as any[]).map((order: any) => {
                const customer = order.customer || (order.customerId && typeof order.customerId === 'object' ? order.customerId : null);
                return {
                    ...order,
                    customer: customer || { companyName: '未知客户', CompanyNickname: '' }
                };
            });
            setProcessingOrders(transformedOrders as Order[]);
        } catch (err: any) {
            console.error('Failed to fetch processing orders:', err);
            setError('加载进行中订单失败');
        } finally {
            setLoading(false);
        }
    };

    const handleOrderChange = async (orderId: string) => {
        setSelectedOrderId(orderId);
        if (!orderId) {
            setSelectedOrder(null);
            setShippingItems([]);
            return;
        }

        const order = processingOrders.find(o => o._id === orderId);
        if (!order) return;

        setSelectedOrder(order);
        setLoading(true);
        setError(null);

        try {
            // Get current stock for all items in the order
            const itemsResponse = await itemService.getAll();
            const allItems = (itemsResponse.data as any).data || itemsResponse.data;
            
            const itemsMap = new Map<string, Item>();
            allItems.forEach((it: Item) => itemsMap.set(it._id, it));

            const initialShippingItems: ShippingItem[] = order.items
                .filter(it => {
                    const itemId = typeof it.itemId === 'object' ? it.itemId._id : it.itemId;
                    const itemData = itemsMap.get(itemId);
                    return itemData && itemData.type === 'PRODUCT';
                })
                .map(it => {
                    const itemId = typeof it.itemId === 'object' ? it.itemId._id : it.itemId;
                    const itemData = itemsMap.get(itemId);
                    return {
                        itemId: itemId,
                        itemName: it.itemName,
                        designNumber: it.designNumber,
                        totalQuantity: it.quantity,
                        alreadyDispatched: it.dispatchedQuantity || 0,
                        currentShipping: 0,
                        currentStock: itemData?.quantity || 0
                    };
                });

            setShippingItems(initialShippingItems);
            if (initialShippingItems.length === 0) {
                setError('该订单没有成品（PRODUCT）可供发货');
            }
        } catch (err: any) {
            console.error('Failed to fetch item details:', err);
            setError('获取产品库存信息失败');
        } finally {
            setLoading(false);
        }
    };

    const updateShippingQuantity = (index: number, quantity: number) => {
        const newItems = [...shippingItems];
        const item = newItems[index];
        
        // Validation: cannot exceed remaining quantity or stock
        const remaining = item.totalQuantity - item.alreadyDispatched;
        let finalQty = Math.max(0, quantity);
        
        if (finalQty > remaining) finalQty = remaining;
        if (finalQty > item.currentStock) {
            // We'll show a warning but allow it? The user said "发货确认后...库存数量改变", 
            // suggesting we should probably prevent shipping more than stock.
        }

        newItems[index] = { ...item, currentShipping: finalQty };
        setShippingItems(newItems);
    };

    const handleSubmit = async () => {
        if (!currentUser || !currentUser.username) {
            setError('用户信息不可用');
            return;
        }

        const itemsToShip = shippingItems.filter(it => it.currentShipping > 0);
        if (itemsToShip.length === 0) {
            setError('请至少为一个产品填写发货数量');
            return;
        }

        // Check stock
        const overStockItems = itemsToShip.filter(it => it.currentShipping > it.currentStock);
        if (overStockItems.length > 0) {
            setError(`部分产品库存不足: ${overStockItems.map(it => it.itemName).join(', ')}`);
            return;
        }

        try {
            setLoading(true);
            setError(null);

            // Create inventory record
            const recordData = {
                items: itemsToShip.map(it => ({
                    itemId: it.itemId,
                    quantity: it.currentShipping
                })),
                type: 'out' as const,
                byUser: currentUser.username,
                description: description || `订单发货: ${selectedOrder?.orderNumber}`,
                orderId: selectedOrderId
            };

            await inventoryRecordService.create(recordData);

            // Create message notification
            const messageData = {
                messageType: 'order dispatch' as const,
                messageTitle: `${currentUser.username} 提交了订单发货出库申请`,
                messageContent: `包含 ${itemsToShip.length} 个产品${description ? `，备注：${description}` : ''}`,
                postedBy: currentUser.username,
                orderRelated: true,
                orderNumber: selectedOrder?.orderNumber
            };

            await messageService.create(messageData);

            setSuccess(`订单 ${selectedOrder?.orderNumber} 的发货出库记录已创建，等待仓管确认后更新库存和订单发货状态`);
            
            // Auto redirect after 2 seconds
            setTimeout(() => {
                onBack();
            }, 2500);

        } catch (err: any) {
            console.error('Failed to create shipping record:', err);
            setError('创建发货记录失败: ' + (err.response?.data?.message || err.message));
        } finally {
            setLoading(false);
        }
    };

    if (loading && processingOrders.length === 0) {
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
                    <h3 className="mb-0">📦 订单发货</h3>
                    <Button variant="outline-secondary" onClick={onBack}>
                        返回
                    </Button>
                </Card.Header>
                <Card.Body>
                    {error && <Alert variant="danger">{error}</Alert>}
                    {success && <Alert variant="success">{success}</Alert>}

                    <Form.Group className="mb-4">
                        <Form.Label>选择进行中的订单 (PROCESSING)</Form.Label>
                        <Form.Select 
                            value={selectedOrderId} 
                            onChange={(e) => handleOrderChange(e.target.value)}
                        >
                            <option value="">-- 请选择订单 --</option>
                            {processingOrders.map(order => (
                                <option key={order._id} value={order._id}>
                                    {order.orderNumber} - {order.customer?.CompanyNickname || order.customer?.companyName || '未知客户'} ({order.description})
                                </option>
                            ))}
                        </Form.Select>
                    </Form.Group>

                    {selectedOrder && (
                        <div className="mb-4">
                            <h5>发货清单 (仅限成品)</h5>
                            {shippingItems.length > 0 ? (
                                <Table striped bordered hover responsive>
                                    <thead>
                                        <tr>
                                            <th>产品名称</th>
                                            <th>图号</th>
                                            <th>订单总量</th>
                                            <th>已发货</th>
                                            <th>库存数量</th>
                                            <th style={{ width: '150px' }}>本次发货数量</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {shippingItems.map((item, index) => {
                                            const remaining = item.totalQuantity - item.alreadyDispatched;
                                            return (
                                                <tr key={index}>
                                                    <td>{item.itemName}</td>
                                                    <td>{item.designNumber}</td>
                                                    <td>{item.totalQuantity}</td>
                                                    <td>{item.alreadyDispatched}</td>
                                                    <td className={item.currentStock < 1 ? 'text-danger' : ''}>
                                                        {item.currentStock}
                                                    </td>
                                                    <td>
                                                        <Form.Control
                                                            type="number"
                                                            min="0"
                                                            max={Math.min(remaining, item.currentStock)}
                                                            value={item.currentShipping}
                                                            onChange={(e) => updateShippingQuantity(index, parseInt(e.target.value) || 0)}
                                                            className={item.currentShipping > item.currentStock ? 'border-danger' : ''}
                                                            disabled={remaining <= 0}
                                                        />
                                                        {remaining <= 0 && <small className="text-success">已全部发货</small>}
                                                        {item.currentShipping > item.currentStock && (
                                                            <small className="text-danger d-block">超出库存</small>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </Table>
                            ) : !loading && (
                                <Alert variant="warning">该订单中没有类型为“成品”的商品。</Alert>
                            )}
                        </div>
                    )}

                    <Form.Group className="mb-4">
                        <Form.Label>备注说明</Form.Label>
                        <Form.Control
                            as="textarea"
                            rows={2}
                            placeholder="请输入发货备注（可选）"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                        />
                    </Form.Group>

                    <div className="d-flex justify-content-between">
                        <Button variant="outline-secondary" onClick={onBack}>
                            取消
                        </Button>
                        <Button
                            variant="primary"
                            onClick={handleSubmit}
                            disabled={loading || !selectedOrderId || shippingItems.length === 0}
                        >
                            {loading ? (
                                <>
                                    <Spinner animation="border" size="sm" className="me-2" />
                                    提交中...
                                </>
                            ) : (
                                '确认发货并提交仓管'
                            )}
                        </Button>
                    </div>
                </Card.Body>
            </Card>
        </Container>
    );
}

