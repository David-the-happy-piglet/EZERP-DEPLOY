import { useState, useEffect } from 'react';
import { Card, Spinner, Row, Col } from 'react-bootstrap';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { orderService } from '../services/api';

interface OrderSummary {
    completedOrders: number;
    inProgressOrders: number;
    totalOrders: number;
    completionRate: number;
}

interface SummaryBadgeProps {
    className?: string;
}

export default function SummaryBadge({ className = '' }: SummaryBadgeProps) {
    const navigate = useNavigate();
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [summary, setSummary] = useState<OrderSummary | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // Check if user has permission to view this component
    const canView = currentUser && ['ADMIN', 'PMANAGER', 'MKT'].includes(currentUser.role);

    useEffect(() => {
        if (canView) {
            fetchAnnualOrderSummary();
        }
    }, [canView]);

    const handleNavigate = (status?: string) => {
        if (status === 'IN_PROGRESS') {
            navigate('/EZERP/Orders?status=IN_PROGRESS');
        } else if (status) {
            navigate(`/EZERP/Orders?status=${status}`);
        } else {
            navigate('/EZERP/Orders');
        }
    };

    const fetchAnnualOrderSummary = async () => {
        try {
            setLoading(true);
            setError(null);

            // Get current year
            const currentYear = new Date().getFullYear();
            const startOfYear = new Date(currentYear, 0, 1);
            const endOfYear = new Date(currentYear, 11, 31, 23, 59, 59);

            // Fetch all orders
            const response = await orderService.getAll();
            const allOrders = (response.data as any[]) || [];

            // Filter orders for current year
            const yearOrders = allOrders.filter((order: any) => {
                const orderDate = new Date(order.createdAt);
                return orderDate >= startOfYear && orderDate <= endOfYear;
            });

            // Calculate summary
            const completedOrders = yearOrders.filter((order: any) => order.status === 'COMPLETED').length;
            const inProgressOrders = yearOrders.filter((order: any) => 
                order.status !== 'COMPLETED' && order.status !== 'CANCELLED'
            ).length;
            const totalOrders = yearOrders.length;
            const completionRate = totalOrders > 0 ? Math.round((completedOrders / totalOrders) * 100) : 0;

            setSummary({
                completedOrders,
                inProgressOrders,
                totalOrders,
                completionRate
            });
        } catch (err: any) {
            console.error('Failed to fetch annual order summary:', err);
            setError('加载年度订单数据失败');
        } finally {
            setLoading(false);
        }
    };

    // Don't render if user doesn't have permission
    if (!canView) {
        return null;
    }

    if (loading) {
        return (
            <Card className={`mt-4 ${className}`}>
                <Card.Header>
                    <h4>年度订单概览</h4>
                </Card.Header>
                <Card.Body className="text-center">
                    <Spinner animation="border" />
                    <p className="mt-2 text-muted">加载中...</p>
                </Card.Body>
            </Card>
        );
    }

    if (error) {
        return (
            <Card className={`mt-4 ${className}`}>
                <Card.Header>
                    <h4>年度订单概览</h4>
                </Card.Header>
                <Card.Body>
                    <div className="alert alert-danger">{error}</div>
                </Card.Body>
            </Card>
        );
    }

    if (!summary) {
        return null;
    }

    const currentYear = new Date().getFullYear();

    return (
        <Card className={`mt-4 ${className}`}>
            <Card.Header className="d-flex justify-content-between align-items-center">
                <h4 className="mb-0">年度订单概览 ({currentYear})</h4>
            </Card.Header>
            <Card.Body>
                <Row className="text-center">
                    <Col md={3} className="mb-3">
                        <div 
                            className="border rounded p-3 h-100 cursor-pointer hover-shadow transition-all" 
                            onClick={() => handleNavigate('COMPLETED')}
                            style={{ cursor: 'pointer' }}
                        >
                            <h5 className="text-success mb-2">
                                <span className="me-2">✓</span>
                                {summary.completedOrders}
                            </h5>
                            <p className="text-muted mb-0">已完成订单</p>
                        </div>
                    </Col>
                    <Col md={3} className="mb-3">
                        <div 
                            className="border rounded p-3 h-100 cursor-pointer hover-shadow transition-all" 
                            onClick={() => handleNavigate('IN_PROGRESS')}
                            style={{ cursor: 'pointer' }}
                        >
                            <h5 className="text-warning mb-2">
                                <span className="me-2">⏱</span>
                                {summary.inProgressOrders}
                            </h5>
                            <p className="text-muted mb-0">进行中订单</p>
                        </div>
                    </Col>
                    <Col md={3} className="mb-3">
                        <div 
                            className="border rounded p-3 h-100 cursor-pointer hover-shadow transition-all" 
                            onClick={() => handleNavigate()}
                            style={{ cursor: 'pointer' }}
                        >
                            <h5 className="text-primary mb-2">
                                <span className="me-2">📋</span>
                                {summary.totalOrders}
                            </h5>
                            <p className="text-muted mb-0">总订单数</p>
                        </div>
                    </Col>
                    <Col md={3} className="mb-3">
                        <div className="border rounded p-3 h-100">
                            <h5 className="text-info mb-2">
                                <span className="me-2">%</span>
                                {summary.completionRate}%
                            </h5>
                            <p className="text-muted mb-0">完成率</p>
                        </div>
                    </Col>
                </Row>
                
                {/* Summary Text */}
                <div className="mt-3 text-center">
                    <p className="text-muted mb-0">
                        <small>
                            本年度共创建 <strong>{summary.totalOrders}</strong> 个订单，
                            其中 <strong className="text-success">{summary.completedOrders}</strong> 个已完成，
                            <strong className="text-warning"> {summary.inProgressOrders}</strong> 个进行中
                        </small>
                    </p>
                </div>
            </Card.Body>
        </Card>
    );
}
