import React, { useState, useEffect } from 'react';
import { Card, Button, Table, Badge, Alert, Spinner, Container, Row, Col, Form } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { itemService } from '../services/api';

interface InventoryTableProps {
    onBack: () => void;
}

interface Item {
    _id: string;
    name: string;
    type: string;
    quantity: number;
    price?: number;
    size?: string;
    standard?: string;
    description?: string;
    designNumber?: string;
    version?: string;
    createdAt: string;
}

type SortField = 'name' | 'type' | 'quantity' | 'version';
type SortDirection = 'asc' | 'desc';
const PAGE_SIZE = 30;

const normalizeVersion = (value?: string) => {
    const match = String(value || 'V1').trim().match(/^v?\s*(\d+)$/i);
    return `V${Math.max(1, match ? parseInt(match[1], 10) : 1)}`;
};

export default function InventoryTable({ onBack }: InventoryTableProps) {
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [items, setItems] = useState<Item[]>([]);
    const [filteredItems, setFilteredItems] = useState<Item[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [typeFilter, setTypeFilter] = useState('');
    const [onlyInStock, setOnlyInStock] = useState(false);
    const [sortField, setSortField] = useState<SortField>('name');
    const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
    const [currentPage, setCurrentPage] = useState(1);

    // Check if user has permission to view stock
    const canViewStock = !!currentUser;

    useEffect(() => {
        if (canViewStock) {
            fetchItems();
        }
    }, [canViewStock]);

    useEffect(() => {
        filterAndSortItems();
    }, [items, searchTerm, typeFilter, onlyInStock, sortField, sortDirection]);

    const fetchItems = async () => {
        try {
            setLoading(true);
            const response = await itemService.getAll();
            setItems((response.data as Item[]) || []);
        } catch (err: any) {
            console.error('Failed to fetch items:', err);
            setError('加载库存数据失败');
        } finally {
            setLoading(false);
        }
    };

    const filterAndSortItems = () => {
        let filtered = [...items];

        // Apply search filter
        if (searchTerm) {
            filtered = filtered.filter(item =>
                item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                item._id.toLowerCase().includes(searchTerm.toLowerCase()) ||
                (item.designNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                normalizeVersion(item.version).toLowerCase().includes(searchTerm.toLowerCase()) ||
                (item.description && item.description.toLowerCase().includes(searchTerm.toLowerCase()))
            );
        }

        // Apply type filter
        if (typeFilter) {
            filtered = filtered.filter(item => item.type === typeFilter);
        }

        // Apply in-stock filter
        if (onlyInStock) {
            filtered = filtered.filter(item => item.quantity > 0);
        }

        // Apply sorting
        filtered.sort((a, b) => {
            let aValue: any, bValue: any;

            switch (sortField) {
                case 'name':
                    aValue = a.name.toLowerCase();
                    bValue = b.name.toLowerCase();
                    break;
                case 'type':
                    aValue = a.type;
                    bValue = b.type;
                    break;
                case 'quantity':
                    aValue = a.quantity;
                    bValue = b.quantity;
                    break;
                case 'version':
                    aValue = parseInt(normalizeVersion(a.version).replace('V', ''), 10);
                    bValue = parseInt(normalizeVersion(b.version).replace('V', ''), 10);
                    break;
                default:
                    return 0;
            }

            if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
            if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
            return 0;
        });

        setFilteredItems(filtered);
        setCurrentPage(1);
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

    const getTypeBadge = (type: string) => {
        switch (type) {
            case 'PRODUCT':
                return <Badge bg="success">产品</Badge>;
            case 'MATERIAL':
                return <Badge bg="primary">原料</Badge>;
            case 'CUTTING_SEMI_PRODUCT':
                return <Badge bg="info">线切割半成品</Badge>;
            case 'SEMI_PRODUCT':
                return <Badge bg="warning">机加工半成品</Badge>;
            case 'DEFECTIVE_PRODUCT':
                return <Badge bg="danger">不合格品</Badge>;
            case 'RESERVED_PRODUCT':
                return <Badge bg="secondary">备品</Badge>;
            case 'OTHER':
                return <Badge bg="info">其他</Badge>;
            default:
                return <Badge bg="secondary">{type}</Badge>;
        }
    };

    const getQuantityBadge = (quantity: number) => {
        return <span className={quantity < 10 ? "text-warning fw-bold" : "text-success fw-bold"}>{quantity}</span>;
    };

    const getUniqueTypes = () => {
        const types = [...new Set(items.map(item => item.type))];
        return types;
    };


    const getTotalItems = () => {
        return filteredItems.reduce((total, item) => total + item.quantity, 0);
    };

    if (!canViewStock) {
        return (
            <Container className="mt-4">
                <Card>
                    <Card.Body className="text-center">
                        <Alert variant="warning">
                            <h4>权限不足</h4>
                            <p>请先登录以查看库存信息</p>
                            <Button variant="outline-secondary" onClick={onBack}>
                                返回
                            </Button>
                        </Alert>
                    </Card.Body>
                </Card>
            </Container>
        );
    }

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

    const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
    const paginatedItems = filteredItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

    return (
        <Container className="mt-4">
            <Card>
                <Card.Header className="d-flex justify-content-between align-items-center">
                    <h3 className="mb-0">📊 库存状态</h3>
                    <div>
                        <Button variant="outline-secondary" onClick={fetchItems} className="me-2">
                            刷新
                        </Button>
                        <Button variant="outline-secondary" onClick={onBack}>
                            返回
                        </Button>
                    </div>
                </Card.Header>
                <Card.Body>
                    {error && <Alert variant="danger">{error}</Alert>}

                    {/* Summary Cards */}
                    <Row className="mb-4">
                        <Col md={6}>
                            <Card className="bg-primary text-white">
                                <Card.Body className="text-center">
                                    <h4>{filteredItems.length}</h4>
                                    <p className="mb-0">物品种类</p>
                                </Card.Body>
                            </Card>
                        </Col>
                        <Col md={6}>
                            <Card className="bg-success text-white">
                                <Card.Body className="text-center">
                                    <h4>{getTotalItems()}</h4>
                                    <p className="mb-0">总数量</p>
                                </Card.Body>
                            </Card>
                        </Col>
                    </Row>

                    {/* Filters */}
                    <Row className="mb-4">
                        <Col md={6}>
                            <Form.Group>
                                <Form.Label>搜索物品</Form.Label>
                                <Form.Control
                                    type="text"
                                    placeholder="按名称、ID或描述搜索..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </Form.Group>
                        </Col>
                        <Col md={6}>
                            <Form.Group>
                                <Form.Label>物品类型</Form.Label>
                                <div className="d-flex align-items-center">
                                <Form.Select
                                    value={typeFilter}
                                    onChange={(e) => setTypeFilter(e.target.value)}
                                        className="me-3"
                                >
                                    <option value="">所有类型</option>
                                    {getUniqueTypes().map(type => (
                                        <option key={type} value={type}>
                                            {type === 'PRODUCT' ? '产品' : 
                                             type === 'MATERIAL' ? '原料' : 
                                             type === 'SEMI_PRODUCT' ? '机加工半成品' : 
                                             type === 'CUTTING_SEMI_PRODUCT' ? '线切割半成品' : 
                                             type === 'DEFECTIVE_PRODUCT' ? '不合格品' :
                                             type === 'RESERVED_PRODUCT' ? '备品' :
                                             type === 'OTHER' ? '其他' : type}
                                        </option>
                                    ))}
                                </Form.Select>
                                    <Form.Check 
                                        type="checkbox"
                                        id="only-in-stock-checkbox"
                                        label="仅看有库存"
                                        checked={onlyInStock}
                                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => setOnlyInStock(e.target.checked)}
                                        className="text-nowrap"
                                    />
                                </div>
                            </Form.Group>
                        </Col>
                    </Row>

                    {/* Items Table */}
                    {filteredItems.length === 0 ? (
                        <Alert variant="info">没有找到匹配的物品</Alert>
                    ) : (
                        <Table striped bordered hover responsive>
                            <thead>
                                <tr>
                                    <th 
                                        onClick={() => handleSort('name')}
                                        style={{ cursor: 'pointer' }}
                                    >
                                        物品名称{getSortIcon('name')}
                                    </th>
                                    <th>图号</th>
                                    <th
                                        onClick={() => handleSort('version')}
                                        style={{ cursor: 'pointer' }}
                                    >
                                        版本{getSortIcon('version')}
                                    </th>
                                    <th 
                                        onClick={() => handleSort('type')}
                                        style={{ cursor: 'pointer' }}
                                    >
                                        类型{getSortIcon('type')}
                                    </th>
                                    <th 
                                        onClick={() => handleSort('quantity')}
                                        style={{ cursor: 'pointer' }}
                                    >
                                        库存数量{getSortIcon('quantity')}
                                    </th>
                                    <th>规格</th>
                                    <th>标准</th>
                                    <th>描述</th>
                                </tr>
                            </thead>
                            <tbody>
                                {paginatedItems.map((item) => (
                                    <tr key={item._id}>
                                        <td>
                                            <div>
                                                <strong>{item.name}</strong>
                                                <br />
                                                <small className="text-muted">{item._id}</small>
                                            </div>
                                        </td>
                                        <td>{item.designNumber || '-'}</td>
                                        <td>{normalizeVersion(item.version)}</td>
                                        <td>{getTypeBadge(item.type)}</td>
                                        <td>{getQuantityBadge(item.quantity)}</td>
                                        <td>{item.size || '-'}</td>
                                        <td>{item.standard || '-'}</td>
                                        <td>
                                            {item.description ? (
                                                <span title={item.description}>
                                                    {item.description.length > 50 
                                                        ? `${item.description.substring(0, 50)}...` 
                                                        : item.description}
                                                </span>
                                            ) : '-'}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    )}
                    {filteredItems.length > PAGE_SIZE && (
                        <div className="d-flex justify-content-between align-items-center mt-3">
                            <span className="text-muted small">
                                第 {currentPage} / {totalPages} 页，共 {filteredItems.length} 条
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
                </Card.Body>
            </Card>
        </Container>
    );
}
