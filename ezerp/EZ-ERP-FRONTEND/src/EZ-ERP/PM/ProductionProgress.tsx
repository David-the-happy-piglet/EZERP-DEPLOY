import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Table, Button, Alert, Spinner, Badge, Modal } from 'react-bootstrap';
import { itemService, inventoryRecordService, orderService } from '../services/api';
import type { Item, Order } from '../types';

interface ProcessedProgress {
    designNumber: string;
    itemName: string;
    targetQuantity: number;
    shippedQuantity: number;
    cuttingSemiQuantity: number;
    machiningSemiQuantity: number;
    productQuantity: number;
    defectiveQuantity: number;
    itemIds: string[];
}

export default function ProductionProgress() {
    const { orderNumber } = useParams<{ orderNumber: string }>();
    const navigate = useNavigate();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [processedData, setProcessedData] = useState<ProcessedProgress[]>([]);
    
    // For History/QC Modal
    const [showHistoryModal, setShowHistoryModal] = useState(false);
    const [selectedDesignNumber, setSelectedDesignNumber] = useState<string | null>(null);
    const [selectedItemName, setSelectedItemName] = useState<string | null>(null);
    const [itemsMap, setItemsMap] = useState<Record<string, Item>>({});
    const [historyRecords, setHistoryRecords] = useState<any[]>([]);
    const [historyLoading, setHistoryLoading] = useState(false);

    useEffect(() => {
        if (orderNumber) {
            fetchData();
        }
    }, [orderNumber]);

    const fetchData = async () => {
        try {
            setLoading(true);
            const [itemsRes, orderRes]: [any, any] = await Promise.all([
                itemService.getByOrderNumber(orderNumber!),
                orderService.getByNumber(orderNumber!)
            ]);

            // Handle potential variations in response format
            const allItems = (Array.isArray(itemsRes.data) ? itemsRes.data : itemsRes.data?.data || []) as Item[];
            const order = (orderRes.data?.data || orderRes.data) as Order;

            // Update items map for lookup in modal
            const newItemsMap: Record<string, Item> = {};
            allItems.forEach(item => {
                newItemsMap[item._id] = item;
            });
            setItemsMap(newItemsMap);

            if (!order || !order.items) {
                setError('订单数据格式错误');
                setLoading(false);
                return;
            }

            // Group by designNumber from order items
            const progressMap = new Map<string, ProcessedProgress>();

            // Initialize from order items (the target production)
            order.items.forEach(orderItem => {
                const dn = orderItem.designNumber || 'Unknown';
                if (!progressMap.has(dn)) {
                    progressMap.set(dn, {
                        designNumber: dn,
                        itemName: orderItem.itemName,
                        targetQuantity: 0,
                        shippedQuantity: 0,
                        cuttingSemiQuantity: 0,
                        machiningSemiQuantity: 0,
                        productQuantity: 0,
                        defectiveQuantity: 0,
                        itemIds: []
                    });
                }
                const entry = progressMap.get(dn)!;
                entry.targetQuantity += orderItem.quantity;
                entry.shippedQuantity += (orderItem.dispatchedQuantity || 0);
            });

            // Add real-time inventory from allItems
            allItems.forEach(item => {
                const dn = item.designNumber || 'Unknown';
                if (!progressMap.has(dn)) {
                    // Item exists in stock but not in this order's item list? 
                    // Should probably still show it if it's related to the order
                    progressMap.set(dn, {
                        designNumber: dn,
                        itemName: item.name,
                        targetQuantity: 0,
                        shippedQuantity: 0,
                        cuttingSemiQuantity: 0,
                        machiningSemiQuantity: 0,
                        productQuantity: 0,
                        defectiveQuantity: 0,
                        itemIds: []
                    });
                }
                const entry = progressMap.get(dn)!;
                if (!entry.itemIds.includes(item._id)) {
                    entry.itemIds.push(item._id);
                }

                switch (item.type) {
                    case 'CUTTING_SEMI_PRODUCT':
                        entry.cuttingSemiQuantity += item.quantity;
                        break;
                    case 'SEMI_PRODUCT':
                        entry.machiningSemiQuantity += item.quantity;
                        break;
                    case 'PRODUCT':
                        entry.productQuantity += item.quantity;
                        break;
                    case 'DEFECTIVE_PRODUCT':
                        entry.defectiveQuantity += item.quantity;
                        break;
                }
            });

            setProcessedData(Array.from(progressMap.values()));
            setLoading(false);
        } catch (err: any) {
            setError(err.response?.data?.message || '加载生产进度数据失败');
            setLoading(false);
        }
    };

    const handleViewHistory = async (designNumber: string, itemName: string, itemIds: string[]) => {
        setSelectedDesignNumber(designNumber);
        setSelectedItemName(itemName);
        setShowHistoryModal(true);
        setHistoryLoading(true);
        try {
            const allRecords: any[] = [];
            
            // Fetch records for each item related to this designNumber
            await Promise.all(itemIds.map(async (itemId) => {
                const res: any = await inventoryRecordService.getByItemId(itemId);
                // The backend returns { success: true, data: [...] }
                const records = res.data?.data || res.data;
                if (Array.isArray(records)) {
                    allRecords.push(...(records as any[]));
                }
            }));
            
            // Sort by date descending
            allRecords.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
            
            // Unique records
            const uniqueRecords = Array.from(new Map(allRecords.map(r => [r._id, r])).values());
                
            setHistoryRecords(uniqueRecords);
        } catch (err) {
            console.error('Failed to fetch history records', err);
        } finally {
            setHistoryLoading(false);
        }
    };

    const getItemTypeDisplay = (type: string) => {
        switch (type) {
            case 'PRODUCT': return '成品';
            case 'SEMI_PRODUCT': return '机加工半成品';
            case 'CUTTING_SEMI_PRODUCT': return '线切割半成品';
            case 'DEFECTIVE_PRODUCT': return '不合格品';
            case 'RESERVED_PRODUCT': return '备品';
            case 'MATERIAL': return '原料';
            case 'OTHER': return '其他';
            default: return type;
        }
    };

    if (loading) return (
        <div className="d-flex justify-content-center align-items-center" style={{ height: '50vh' }}>
            <Spinner animation="border" />
        </div>
    );

    return (
        <div className="container-fluid mt-4 pb-5">
            <div className="d-flex justify-content-between align-items-center mb-4">
                <h3>订单 {orderNumber} 生产进度</h3>
                <Button variant="secondary" onClick={() => navigate('/EZERP/PM')}>返回项目管理</Button>
            </div>

            {error && <Alert variant="danger">{error}</Alert>}

            <div className="card shadow-sm">
                <div className="card-body p-0">
                    <Table responsive hover className="mb-0">
                        <thead className="table-light">
                            <tr>
                                <th>图号</th>
                                <th>项目名称</th>
                                <th className="text-center">应生产总数量</th>
                                <th className="text-center">线切割半成品</th>
                                <th className="text-center">机加工半成品</th>
                                <th className="text-center">成品</th>
                                <th className="text-center">已发货数量</th>
                                <th className="text-center">废品</th>
                                <th className="text-center">操作</th>
                            </tr>
                        </thead>
                        <tbody>
                            {processedData.length === 0 ? (
                                <tr>
                                    <td colSpan={9} className="text-center py-4 text-muted">暂无生产进度信息</td>
                                </tr>
                            ) : (
                                processedData.map((data: ProcessedProgress, index: number) => (
                                    <tr key={index}>
                                        <td className="fw-bold">{data.designNumber}</td>
                                        <td>{data.itemName}</td>
                                        <td className="text-center fw-bold">{data.targetQuantity}</td>
                                        <td className="text-center text-primary">{data.cuttingSemiQuantity}</td>
                                        <td className="text-center text-primary">{data.machiningSemiQuantity}</td>
                                        <td className="text-center text-success fw-bold">{data.productQuantity}</td>
                                        <td className="text-center text-info">{data.shippedQuantity}</td>
                                        <td className="text-center text-danger">{data.defectiveQuantity}</td>
                                        <td className="text-center">
                                            <Button 
                                                size="sm" 
                                                variant="outline-primary"
                                                onClick={() => handleViewHistory(data.designNumber, data.itemName, data.itemIds)}
                                            >
                                                查看记录
                                            </Button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </Table>
                </div>
            </div>

            {/* History Modal */}
            <Modal show={showHistoryModal} onHide={() => setShowHistoryModal(false)} size="xl">
                <Modal.Header closeButton>
                    <Modal.Title>
                        图号 {selectedDesignNumber} - {selectedItemName} 的流转与质检记录
                    </Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {historyLoading ? (
                        <div className="text-center py-4"><Spinner animation="border" /></div>
                    ) : historyRecords.length === 0 ? (
                        <p className="text-center py-4 text-muted">无相关记录</p>
                    ) : (
                        <Table striped bordered hover responsive size="sm">
                            <thead className="table-light">
                                <tr>
                                    <th>操作人</th>
                                    <th>日期</th>
                                    <th>记录类型</th>
                                    <th>产品类型</th>
                                    <th className="text-center">原始数量</th>
                                    <th className="text-center">实际入库数量</th>
                                    <th>尺寸质检</th>
                                    <th>外观质检</th>
                                    <th>备注</th>
                                </tr>
                            </thead>
                            <tbody>
                                {historyRecords.map((record: any) => {
                                    // In a single record, there might be multiple items.
                                    // We only care about items that belong to the selected designNumber.
                                    const designItems = record.items.filter((ri: any) => 
                                        processedData.find((d: ProcessedProgress) => d.designNumber === selectedDesignNumber)?.itemIds.includes(ri.itemId)
                                    );

                                    return designItems.map((ri: any, idx: number) => {
                                        const itemDetail = itemsMap[ri.itemId];
                                        const rejectedSize = record.SizeRejectedItems?.find((x: any) => x.itemId === ri.itemId)?.quantity || 0;
                                        const rejectedAppearance = record.AppearanceRejectedItems?.find((x: any) => x.itemId === ri.itemId)?.quantity || 0;
                                        
                                        // Based on ERP logic: 
                                        // originalSubmittedQty = current_ri_qty + size_rejected + appearance_rejected
                                        // actualQuantity (passed both) = ri.quantity
                                        const actualQuantity = ri.quantity;
                                        const originalSubmittedQty = record.type === 'in' ? (ri.quantity + rejectedSize + rejectedAppearance) : ri.quantity;

                                        return (
                                            <tr key={`${record._id}-${ri.itemId}`}>
                                                {idx === 0 && (
                                                    <>
                                                        <td rowSpan={designItems.length}>{record.byUser}</td>
                                                        <td rowSpan={designItems.length}>{new Date(record.createdAt).toLocaleString()}</td>
                                                        <td rowSpan={designItems.length}>
                                                            <Badge bg={record.type === 'in' ? 'success' : 'warning'}>
                                                                {record.type === 'in' ? '入库' : '出库'}
                                                            </Badge>
                                                        </td>
                                                    </>
                                                )}
                                                <td>{itemDetail ? getItemTypeDisplay(itemDetail.type) : '-'}</td>
                                                <td className="text-center">{originalSubmittedQty}</td>
                                                <td className="text-center fw-bold">
                                                    {record.type === 'in' ? actualQuantity : '-'}
                                                </td>
                                                {idx === 0 && (
                                                    <>
                                                        <td rowSpan={designItems.length}>
                                                            {record.type === 'in' ? (
                                                                <div className="d-flex align-items-center gap-2">
                                                                    {record.SizeQChecked ? (
                                                                        <Badge bg="success">通过</Badge>
                                                                    ) : (
                                                                        <Badge bg="secondary">未检</Badge>
                                                                    )}
                                                                    {record.SizeQCheckedBy && <small>({record.SizeQCheckedBy})</small>}
                                                                    {record.SizeQCDescription && <div className="small text-muted">{record.SizeQCDescription}</div>}
                                                                </div>
                                                            ) : '-'}
                                                        </td>
                                                        <td rowSpan={designItems.length}>
                                                            {record.type === 'in' ? (
                                                                <div className="d-flex align-items-center gap-2">
                                                                    {record.AppearanceQChecked ? (
                                                                        <Badge bg="success">通过</Badge>
                                                                    ) : (
                                                                        <Badge bg="secondary">未检</Badge>
                                                                    )}
                                                                    {record.AppearanceQCheckedBy && <small>({record.AppearanceQCheckedBy})</small>}
                                                                    {record.AppearanceQCDescription && <div className="small text-muted">{record.AppearanceQCDescription}</div>}
                                                                </div>
                                                            ) : '-'}
                                                        </td>
                                                        <td rowSpan={designItems.length}>{record.description || '-'}</td>
                                                    </>
                                                )}
                                            </tr>
                                        );
                                    });
                                })}
                            </tbody>
                        </Table>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowHistoryModal(false)}>关闭</Button>
                </Modal.Footer>
            </Modal>
        </div>
    );
}
