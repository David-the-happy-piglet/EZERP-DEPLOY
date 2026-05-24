import { useState, useEffect, ChangeEvent, useRef } from 'react';
import { Card, Button, Form, Alert, Spinner, Table, Container } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { inventoryRecordService, itemService, messageService } from '../services/api';

interface InventoryChangeProps {
    type: 'in' | 'out';
    onBack: () => void;
}

interface Item {
    _id: string;
    name: string;
    type: string;
    quantity: number;
    size?: string;
    standard?: string;
    description?: string;
    orderNumber?: string;
    price?: number;
    folderPath?: string;
    designNumber?: string;
    version?: string;
}

interface InventoryItem {
    itemId: string;
    quantity: number;
}

const normalizeVersion = (value?: string) => {
    const match = String(value || 'V1').trim().match(/^v?\s*(\d+)$/i);
    return `V${Math.max(1, match ? parseInt(match[1], 10) : 1)}`;
};

export default function InventoryChange({ type, onBack }: InventoryChangeProps) {
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [items, setItems] = useState<Item[]>([]);
    const [filteredAvailableItems, setFilteredAvailableItems] = useState<Item[]>([]);
    const [itemSearchTerm, setItemSearchTerm] = useState('');
    const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
    const [description, setDescription] = useState('');
    const [inventoryDate, setInventoryDate] = useState(new Date().toISOString().split('T')[0]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState<string | null>(null);
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState<any>(null);
    const importFileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        fetchItems();
    }, []);

    useEffect(() => {
        if (itemSearchTerm.trim() === '') {
            setFilteredAvailableItems([]);
        } else {
            const term = itemSearchTerm.toLowerCase();
            const filtered = items.filter((item: Item) => 
                (item.name || '').toLowerCase().includes(term) ||
                (item.designNumber || '').toLowerCase().includes(term) ||
                normalizeVersion(item.version).toLowerCase().includes(term) ||
                (item.description || '').toLowerCase().includes(term)
            );
            setFilteredAvailableItems(filtered.slice(0, 10)); // Limit to top 10 results for performance/UI
        }
    }, [itemSearchTerm, items]);

    const fetchItems = async () => {
        try {
            setLoading(true);
            const response = await itemService.getAll();
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const responseData = response.data as any;
            // Check if the response is wrapped in { success: true, data: [...] }
            const items = Array.isArray(responseData) ? responseData : (responseData.data || []);
            setItems(items as Item[]);
        } catch (err: any) {
            console.error('Failed to fetch items:', err);
            setError('加载物品列表失败');
        } finally {
            setLoading(false);
        }
    };

    const addInventoryItem = (item: Item) => {
        // Check if already added
        if (inventoryItems.some((ii: InventoryItem) => ii.itemId === item._id)) {
            alert('该物品已在清单中');
            return;
        }
        setInventoryItems([...inventoryItems, { itemId: item._id, quantity: 1 }]);
        setItemSearchTerm(''); // Clear search after adding
    };

    const removeInventoryItem = (index: number) => {
        const newItems = inventoryItems.filter((_, i) => i !== index);
        setInventoryItems(newItems);
    };

    const updateInventoryItem = (index: number, field: 'itemId' | 'quantity', value: string | number) => {
        const newItems = [...inventoryItems];
        newItems[index] = { ...newItems[index], [field]: value };
        setInventoryItems(newItems);
    };

    const handleSubmit = async () => {
        if (!currentUser || !currentUser.username) {
            setError('用户信息不可用');
            return;
        }

        // Validate form
        if (inventoryItems.length === 0) {
            setError('请至少添加一个物品');
            return;
        }

        const hasEmptyItems = inventoryItems.some(item => !item.itemId || item.quantity <= 0);
        if (hasEmptyItems) {
            setError('请填写所有物品信息，数量必须大于0');
            return;
        }

        // Validate stock levels for outbound operations
        if (type === 'out') {
            const outOfStockItems = inventoryItems.filter(invItem => isOutOfStock(invItem.itemId, invItem.quantity));
            if (outOfStockItems.length > 0) {
                const itemNames = outOfStockItems.map(invItem => {
                    const itemData = items.find(i => i._id === invItem.itemId);
                    return itemData?.name || '未知物品';
                });
                setError(`库存不足，无法进行出库操作：${itemNames.join(', ')}`);
                return;
            }
        }

        try {
            setLoading(true);
            setError(null);

            // Create inventory record
            const recordData = {
                items: inventoryItems,
                type: type,
                byUser: currentUser.username,
                description: description || undefined,
                inventoryDate
            };

            await inventoryRecordService.create(recordData);

            // Create message notification
            const itemsWithDetails = inventoryItems.map(invItem => {
                const itemData = items.find(i => i._id === invItem.itemId);
                return `${itemData?.name || '未知'} (图号: ${itemData?.designNumber || '-'} ${normalizeVersion(itemData?.version)}) [${getItemTypeDisplay(itemData?.type || '')}] x ${invItem.quantity}`;
            });

            const messageData = {
                messageType: 'inventory record' as const,
                messageTitle: `${currentUser.username} 进行了${type === 'in' ? '入库' : '出库'}操作`,
                messageContent: `操作包含以下物品：\n${itemsWithDetails.join('\n')}${description ? `\n\n备注：${description}` : ''}`,
                postedBy: currentUser.username
            };

            await messageService.create(messageData);

            setSuccess(`${type === 'in' ? '入库' : '出库'}记录已创建，等待确认后生效`);
            
            // Reset form
            setInventoryItems([]);
            setDescription('');
            
            // Auto redirect after 2 seconds
            setTimeout(() => {
                onBack();
            }, 2000);

        } catch (err: any) {
            console.error('Failed to create inventory record:', err);
            setError('创建记录失败，请重试');
        } finally {
            setLoading(false);
        }
    };

    const handleBatchImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file || !currentUser?.username) return;

        try {
            setImporting(true);
            setError(null);
            const response = await inventoryRecordService.batchImport(file, currentUser.username);
            const result = (response.data as any).data || response.data;
            setImportResult(result);
            setSuccess(`批量导入完成：创建 ${result.recordsCreated} 条入库记录，共 ${result.totalQuantity} 件`);
        } catch (err: any) {
            setError(err.response?.data?.message || '批量导入失败');
        } finally {
            setImporting(false);
            if (importFileInputRef.current) importFileInputRef.current.value = '';
        }
    };

    const getItemCurrentStock = (itemId: string) => {
        const item = items.find(i => i._id === itemId);
        return item ? item.quantity : 0;
    };

    const isOutOfStock = (itemId: string, quantity: number) => {
        if (type === 'out') {
            const currentStock = getItemCurrentStock(itemId);
            return currentStock < quantity;
        }
        return false;
    };

    const getItemTypeDisplay = (type: string) => {
        switch (type) {
            case 'PRODUCT':
                return '产品';
            case 'MATERIAL':
                return '原料';
            case 'CUTTING_SEMI_PRODUCT':
                return '线切割半成品';
            case 'SEMI_PRODUCT':
                return '机加工半成品';
            case 'DEFECTIVE_PRODUCT':
                return '不合格品';
            case 'RESERVED_PRODUCT':
                return '备品';
            case 'OTHER':
                return '其他';
            default:
                return type;
        }
    };

    if (loading && items.length === 0) {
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
        <Container fluid className="mt-4 px-4">
            <Card>
                <Card.Header className="d-flex justify-content-between align-items-center">
                    <h3 className="mb-0">
                        {type === 'in' ? '📥 入库操作' : '📤 出库操作'}
                    </h3>
                    <div className="d-flex gap-2">
                        {type === 'in' && (
                            <>
                                <Button
                                    variant="outline-success"
                                    as="a"
                                    href={inventoryRecordService.getBatchImportTemplateUrl()}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    下载导入模板
                                </Button>
                                <Button
                                    variant="success"
                                    onClick={() => importFileInputRef.current?.click()}
                                    disabled={importing}
                                >
                                    {importing ? '导入中...' : 'Excel 批量入库'}
                                </Button>
                                <input
                                    ref={importFileInputRef}
                                    type="file"
                                    accept=".xlsx,.xls"
                                    className="d-none"
                                    onChange={handleBatchImportFileChange}
                                />
                            </>
                        )}
                        <Button variant="outline-secondary" onClick={onBack}>
                            返回
                        </Button>
                    </div>
                </Card.Header>
                <Card.Body>
                    {error && <Alert variant="danger">{error}</Alert>}
                    {success && <Alert variant="success">{success}</Alert>}
                    {importResult?.errors?.length > 0 && (
                        <Alert variant="warning">
                            <div className="fw-bold mb-2">部分行导入失败：</div>
                            <ul className="mb-0">
                                {importResult.errors.map((err: any) => (
                                    <li key={err.row}>第 {err.row} 行：{err.error}</li>
                                ))}
                            </ul>
                        </Alert>
                    )}

                    {type === 'in' && (
                        <Form.Group className="mb-4">
                            <Form.Label>入库日期</Form.Label>
                            <Form.Control
                                type="date"
                                value={inventoryDate}
                                onChange={(e) => setInventoryDate(e.target.value)}
                            />
                        </Form.Group>
                    )}

                    {/* Items Selection */}
                    <div className="mb-4">
                        <div className="mb-3">
                            <h5>添加物品</h5>
                            <Form.Group className="mb-2">
                                <Form.Control
                                    type="text"
                                    placeholder="输入图号或产品名称搜索..."
                                    value={itemSearchTerm}
                                    onChange={(e) => setItemSearchTerm(e.target.value)}
                                />
                            </Form.Group>
                            
                            {/* Search Results */}
                            {filteredAvailableItems.length > 0 && (
                                <Card className="border shadow-sm mb-3">
                                    <Table hover size="sm" className="mb-0">
                                        <thead className="table-light">
                                            <tr>
                                                <th>图号</th>
                                                <th>版本</th>
                                                <th>名称</th>
                                                <th>类型</th>
                                                <th>备注</th>
                                                <th>操作</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {filteredAvailableItems.map((item: Item) => (
                                                <tr key={item._id}>
                                                    <td>{item.designNumber || '-'}</td>
                                                    <td>{normalizeVersion(item.version)}</td>
                                                    <td>{item.name}</td>
                                                    <td>{getItemTypeDisplay(item.type)}</td>
                                                    <td className="text-muted small" style={{ maxWidth: '200px' }}>
                                                        {item.description || '-'}
                                                    </td>
                                                    <td>
                                                        <Button 
                                                            variant="primary" 
                                                            size="sm" 
                                                            onClick={() => addInventoryItem(item)}
                                                        >
                                                            添加
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </Card>
                            )}
                        </div>

                        <div className="d-flex justify-content-between align-items-center mb-3">
                            <h5>物品清单</h5>
                        </div>

                        {inventoryItems.length === 0 ? (
                            <Alert variant="info">
                                请在上方输入搜索并添加物品
                            </Alert>
                        ) : (
                            <Table striped bordered hover>
                                <thead>
                                    <tr>
                                        <th>图号</th>
                                        <th>版本</th>
                                        <th>名称</th>
                                        <th>当前库存</th>
                                        <th>{type === 'in' ? '入库数量' : '出库数量'}</th>
                                        <th>操作</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {inventoryItems.map((invItem: InventoryItem, index: number) => {
                                        const itemData = items.find((i: Item) => i._id === invItem.itemId);
                                        return (
                                        <tr key={index}>
                                                <td>{itemData?.designNumber || '-'}</td>
                                                <td>{normalizeVersion(itemData?.version)}</td>
                                                <td>{itemData?.name || '加载中...'}</td>
                                            <td>
                                                    {invItem.itemId ? getItemCurrentStock(invItem.itemId) : '-'}
                                            </td>
                                            <td>
                                                <Form.Control
                                                    type="number"
                                                    min="1"
                                                        value={invItem.quantity}
                                                        onChange={(e: ChangeEvent<HTMLInputElement>) => updateInventoryItem(index, 'quantity', parseInt(e.target.value) || 1)}
                                                        className={isOutOfStock(invItem.itemId, invItem.quantity) ? 'border-danger' : ''}
                                                />
                                                    {isOutOfStock(invItem.itemId, invItem.quantity) && (
                                                    <small className="text-danger d-block">
                                                        库存不足！
                                                    </small>
                                                )}
                                            </td>
                                            <td>
                                                <Button
                                                    variant="outline-danger"
                                                    size="sm"
                                                    onClick={() => removeInventoryItem(index)}
                                                >
                                                    删除
                                                </Button>
                                            </td>
                                        </tr>
                                        );
                                    })}
                                </tbody>
                            </Table>
                        )}
                    </div>

                    {/* Description */}
                    <div className="mb-4">
                        <Form.Group>
                            <Form.Label>备注说明</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={3}
                                placeholder="请输入备注说明（可选）"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                            />
                        </Form.Group>
                    </div>

                    {/* Submit Button */}
                    <div className="d-flex justify-content-between">
                        <Button variant="outline-secondary" onClick={onBack}>
                            取消
                        </Button>
                        <Button
                            variant={type === 'in' ? 'success' : 'warning'}
                            onClick={handleSubmit}
                            disabled={loading || inventoryItems.length === 0}
                        >
                            {loading ? (
                                <>
                                    <Spinner animation="border" size="sm" className="me-2" />
                                    提交中...
                                </>
                            ) : (
                                `提交${type === 'in' ? '入库' : '出库'}记录`
                            )}
                        </Button>
                    </div>
                </Card.Body>
            </Card>
        </Container>
    );
}
