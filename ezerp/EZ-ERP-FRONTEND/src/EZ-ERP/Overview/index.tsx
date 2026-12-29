import { chinaDay, isOverdue, orderDate } from '../utils/businessDate';
import { FiBell, FiChevronRight, FiClipboard, FiInbox, FiLayers, FiMessageSquare, FiPackage, FiRefreshCw, FiCheckSquare } from 'react-icons/fi';
import type { Access } from '../Machining/api';
import type { Order } from '../types';
import './overview.css';
import { normalizeVersion } from '../utils/productVersion';
import { useState, useEffect } from 'react';
import { Card, Table, Button, Badge, Spinner, Form, Modal, ListGroup } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { taskService, messageService, inventoryRecordService, orderService } from '../services/api';
import SummaryBadge from './SummaryBadge';
import { hasAnyRole, Role } from '../utils/roles';

// Generate a random ID for messages
/* const generateMessageId = () => {
    return `MSG-${Math.random().toString(36).substring(2, 10)}`;
}; */

interface Task {
    _id: string;
    title: string;
    description: string;
    assignedTo: string;
    assignedBy: string;
    postDate: string;
    dueDate: string;
    status: 'pending' | 'in progress' | 'completed';
    priority: 'low' | 'medium' | 'high';
    orderRelated: boolean;
    orderNumber?: string;
}

// Update the Message interface to match the API service
interface Message {
    _id?: string;
    messageType: 'new order' | 'order status change' | 'order update' | 'others' | 'task related' | 'inventory record' | 'qc check' | 'order dispatch';
    messageTitle: string;
    messageContent: string;
    postedBy: string;
    orderRelated?: boolean;
    orderNumber?: string;
    postDate?: Date | string;
    readBy?: string[];
}

type SortField = 'dueDate' | 'priority' | null;
type SortDirection = 'asc' | 'desc';

interface InboundRecordDetail {
    recordId: string;
    createdAt: string;
    itemName: string;
    designNumber: string;
    version?: string;
    quantity: number;
    inboundBy?: string;
    signedBy?: string;
    sizeQCBy?: string;
    appearanceQCBy?: string;
    description?: string;
}

interface TodayInboundBucket {
    type: string;
    label: string;
    quantity: number;
    records: InboundRecordDetail[];
}

interface OverviewOrderProgress {
    orderId: string;
    orderNumber: string;
    targetQuantity: number;
    completedQuantity: number;
    completedPercent: number;
    productStockPercent: number;
    dueDate?: string;
    yesterday: {
        cuttingSemiQuantity: number;
        machiningSemiQuantity: number;
        semiQuantity: number;
        productQuantity: number;
        defectiveQuantity: number;
        semiPercent: number;
        productPercent: number;
        defectivePercent: number;
    };
}

interface ProductionOverview {
    dates: {
        today: string;
        previousDay: string;
    };
    orderProgress: OverviewOrderProgress[];
    todayInbound: TodayInboundBucket[];
}

export default function Overview({ access }: { access: Access & { refresh: () => void } }) {
    const navigate = useNavigate();
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // For sorting
    const [sortField, setSortField] = useState<SortField>('dueDate');
    const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

    // For task start modal
    const [showStartModal, setShowStartModal] = useState(false);
    const [selectedTask, setSelectedTask] = useState<Task | null>(null);
    const [messageContent, setMessageContent] = useState('');

    // Add state for messages
    const [messages, setMessages] = useState<Message[]>([]);
    const [messagesLoading, setMessagesLoading] = useState(true);
    const [messagesError, setMessagesError] = useState<string | null>(null);

    // Add state for completion modal
    const [showCompleteModal, setShowCompleteModal] = useState(false);
    const [completionMessage, setCompletionMessage] = useState('');
    const [productionOverview, setProductionOverview] = useState<ProductionOverview | null>(null);
    const [productionOverviewLoading, setProductionOverviewLoading] = useState(true);
    const [productionOverviewError, setProductionOverviewError] = useState<string | null>(null);
    const [selectedInboundBucket, setSelectedInboundBucket] = useState<TodayInboundBucket | null>(null);
    const [annualOrders, setAnnualOrders] = useState<Order[] | null>();
    const [alertsError, setAlertsError] = useState(false);
    const [alerts, setAlerts] = useState<Array<{ title: string; content: string; variant: string; action?: string }>>([]);

    useEffect(() => {
        fetchUserTasks();
        fetchProductionOverview();
        fetchRoleAlerts();
        if (currentUser && currentUser.username) {
            fetchMessages();
        }
    }, [currentUser]);

    const fetchRoleAlerts = async () => {
        if (!currentUser) return;
        try {
            const [ordersRes, recordsRes] = await Promise.allSettled([
                orderService.getAll(),
                inventoryRecordService.getAll()
            ]);
            const allOrders = ordersRes.status === 'fulfilled' ? (ordersRes.value.data as Order[]) || [] : [];
            setAnnualOrders(ordersRes.status === 'fulfilled' ? allOrders : null);
            setAlertsError(ordersRes.status === 'rejected' || recordsRes.status === 'rejected');
            const payload = recordsRes.status === 'fulfilled' ? recordsRes.value.data as any : [];
            const recordsData = payload.data || payload || [];
            const nextAlerts: Array<{ title: string; content: string; variant: string; action?: string }> = [];

            if (hasAnyRole(currentUser, Role.PMANAGER, Role.ADMIN)) {
                allOrders
                    .filter(order => ['PENDING'].includes(order.status) || (order.items || []).every((item: any) => !(item.productionProcess || []).length))
                    .slice(0, 5)
                    .forEach(order => nextAlerts.push({
                        title: '待设置生产工艺',
                        content: `订单 ${order.orderNumber} 待设置生产工艺`,
                        variant: 'warning',
                        action: '/EZERP/PM?order=' + encodeURIComponent(order.orderNumber)
                    }));
            }

            if (hasAnyRole(currentUser, Role.CUTTING, Role.MACHINING, Role.MKT, Role.PLATING, Role.ADMIN)) {
                allOrders
                    .filter(order => ['PROCESSING', 'SHIPPED'].includes(order.status))
                    .filter(order => (order.items || []).some((item: any) => (item.productionProcess || []).some((step: any) => {
                        if (hasAnyRole(currentUser, Role.CUTTING)) return step.type === 'CUTTING' && !step.cuttingInfo?.ingotNumber;
                        if (hasAnyRole(currentUser, Role.MACHINING)) return ['MACHINING', 'SECONDARY_MACHINING', 'WIRE_THREAD_INSERT'].includes(step.type);
                        if (hasAnyRole(currentUser, Role.MKT, Role.PLATING)) return step.type === 'SURFACE';
                        return true;
                    })))
                    .slice(0, 5)
                    .forEach(order => nextAlerts.push({
                        title: '待完善生产工艺信息',
                        content: `订单 ${order.orderNumber} 有工序信息需要补充`,
                        variant: 'info',
                        action: '/EZERP/PM?order=' + encodeURIComponent(order.orderNumber)
                    }));
            }

            if (hasAnyRole(currentUser, Role.FINANCE, Role.ADMIN)) {
                recordsData
                    .filter((record: any) =>
                        record.type === 'in'
                        && !record.financeConfirmed
                        && record.financeReviewStatus !== 'changes_requested'
                        && !(record.financeOpinion && !record.financeReviewStatus)
                    )
                    .slice(0, 5)
                    .forEach((record: any) => nextAlerts.push({
                        title: '待财务审核',
                        content: `入库申请 ${record._id} 需要财务确认`,
                        variant: 'primary',
                        action: '/EZERP/Inventory?view=records&record=' + encodeURIComponent(record._id)
                    }));
            }

            recordsData
                .filter((record: any) =>
                    record.type === 'in'
                    && !record.financeConfirmed
                    && (
                        record.financeReviewStatus === 'changes_requested'
                        || (record.financeOpinion && !record.financeReviewStatus)
                    )
                    && (
                        hasAnyRole(currentUser, Role.INVENTORY, Role.ADMIN)
                        || record.byUser === currentUser.username
                    )
                )
                .slice(0, 5)
                .forEach((record: any) => nextAlerts.push({
                    title: '财务退回待修改',
                    content: `入库申请 ${record._id}：${record.financeOpinion || '请按财务意见修改'}`,
                    variant: 'danger',
                    action: '/EZERP/Inventory?view=records&record=' + encodeURIComponent(record._id)
                }));

            if (hasAnyRole(currentUser, Role.QC, Role.ADMIN)) {
                recordsData
                    .filter((record: any) => record.type === 'in' && (!record.SizeQChecked || !record.AppearanceQChecked))
                    .slice(0, 5)
                    .forEach((record: any) => nextAlerts.push({
                        title: '待质检',
                        content: `入库申请 ${record._id} 需要质检`,
                        variant: 'secondary',
                        action: '/EZERP/Inventory?view=records&record=' + encodeURIComponent(record._id)
                    }));
            }

            if (hasAnyRole(currentUser, Role.ADMIN)) {
                const today = chinaDay();
                allOrders
                    .filter(order => isOverdue(order, today))
                    .slice(0, 5)
                    .forEach(order => nextAlerts.push({
                        title: '超时订单',
                        content: `订单 ${order.orderNumber} 已超过截止日期`,
                        variant: 'danger',
                        action: '/EZERP/PM?order=' + encodeURIComponent(order.orderNumber)
                    }));
                allOrders
                    .filter(order => (order.items || []).some((item: any) => (item.customerFeedback || []).some((feedback: any) => feedback.status !== '已处理')))
                    .slice(0, 5)
                    .forEach(order => nextAlerts.push({
                        title: '客户反馈',
                        content: `订单 ${order.orderNumber} 有未处理客户反馈`,
                        variant: 'danger',
                        action: '/EZERP/PM?order=' + encodeURIComponent(order.orderNumber)
                    }));
            }

            setAlerts(nextAlerts);
        } catch (err) {
            setAlertsError(true);
            console.error('Failed to fetch role alerts:', err);
        }
    };

    useEffect(() => {
        if (tasks.length > 0) {
            sortTasks();
        }
    }, [sortField, sortDirection]);

    const fetchUserTasks = async () => {
        if (!currentUser || !currentUser.username) {
            setError('User information not available');
            setLoading(false);
            return;
        }

        try {
            setLoading(true);
            // Fetch tasks assigned to the current user
            const response = await taskService.getByAssignee(currentUser.username);
            // Filter for only pending and in progress tasks
            const activeTasks = (response.data as Task[]).filter(
                task => task.status === 'pending' || task.status === 'in progress'
            );
            setTasks(activeTasks);
            sortTasks(activeTasks);
            setLoading(false);
        } catch (err: any) {
            console.error('Failed to fetch tasks:', err);
            setError('Failed to load your tasks');
            setLoading(false);
        }
    };

    const fetchProductionOverview = async () => {
        try {
            setProductionOverviewLoading(true);
            const response = await inventoryRecordService.getOverviewProduction();
            const responseData = response.data as any;
            setProductionOverview(responseData.data || responseData);
            setProductionOverviewError(null);
        } catch (err: any) {
            console.error('加载生产总览失败:', err);
            setProductionOverviewError('加载订单进度和入库图表失败');
        } finally {
            setProductionOverviewLoading(false);
        }
    };

    const sortTasks = (tasksToSort = tasks) => {
        if (!sortField) return;

        const sorted = [...tasksToSort].sort((a, b) => {
            if (sortField === 'dueDate') {
                const dateA = new Date(a.dueDate).getTime();
                const dateB = new Date(b.dueDate).getTime();
                return sortDirection === 'asc' ? dateA - dateB : dateB - dateA;
            } else if (sortField === 'priority') {
                const priorityMap = { low: 1, medium: 2, high: 3 };
                const priorityA = priorityMap[a.priority] || 0;
                const priorityB = priorityMap[b.priority] || 0;
                return sortDirection === 'asc' ? priorityA - priorityB : priorityB - priorityA;
            }
            return 0;
        });

        setTasks(sorted);
    };

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            // Toggle direction if clicking the same field
            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
        } else {
            // New field, set to ascending
            setSortField(field);
            setSortDirection('asc');
        }
    };

    const getSortIcon = (field: SortField) => {
        if (sortField !== field) return null;

        return sortDirection === 'asc'
            ? ' ↑' // Ascending arrow
            : ' ↓'; // Descending arrow
    };

    const handleViewTaskDetails = (task: Task) => {
        if (task.orderRelated && task.orderNumber) {
            navigate(`/EZERP/PM/${task.orderNumber}/Tasks`);
        } else {
            // For now, just navigate to PM page for non-order tasks
            navigate('/EZERP/PM');
        }
    };

    const handleStartTask = (task: Task) => {
        setSelectedTask(task);
        setMessageContent('');
        setShowStartModal(true);
    };

    const handleSubmitStart = async () => {
        if (!selectedTask || !currentUser || !currentUser.username) return;

        try {
            // 1. Update task status to "in progress"
            await taskService.update(selectedTask._id, {
                ...selectedTask,
                status: 'in progress'
            });

            // 2. Create a new message
            const messagePayload: Message = {
                messageType: 'task related',
                messageTitle: `${currentUser.username} 开始了任务: ${selectedTask.title}`,
                messageContent: messageContent || '任务已开始。',
                postedBy: currentUser.username,
                orderRelated: selectedTask.orderRelated,
                orderNumber: selectedTask.orderNumber
            };

            await messageService.create(messagePayload);

            // 3. Close modal and refresh tasks
            setShowStartModal(false);
            fetchUserTasks();
        } catch (err: any) {
            console.error('Failed to start task:', err);
            setError('Failed to start the task. Please try again.');
        }
    };

    const handleMarkComplete = (task: Task) => {
        setSelectedTask(task);
        setCompletionMessage('');
        setShowCompleteModal(true);
    };

    const handleSubmitCompletion = async () => {
        if (!selectedTask || !currentUser || !currentUser.username) return;

        try {
            // 1. Update task status to "completed"
            await taskService.markAsCompleted(selectedTask._id);

            // 2. Create a new message
            const messagePayload: Message = {
                messageType: 'task related',
                messageTitle: `${currentUser.username} 完成了任务: ${selectedTask.title}`,
                messageContent: completionMessage || '任务已完成。',
                postedBy: currentUser.username,
                orderRelated: selectedTask.orderRelated,
                orderNumber: selectedTask.orderNumber
            };

            await messageService.create(messagePayload);

            // 3. Close modal and refresh tasks
            setShowCompleteModal(false);
            fetchUserTasks();
            // Also refresh messages to show the new one
            fetchMessages();
        } catch (err: any) {
            console.error('Failed to complete task:', err);
            setError('Failed to complete the task. Please try again.');
        }
    };

    const getPriorityBadge = (priority: string) => {
        switch (priority) {
            case 'low':
                return <Badge bg="info">低</Badge>;
            case 'medium':
                return <Badge bg="warning">中</Badge>;
            case 'high':
                return <Badge bg="danger">高</Badge>;
            default:
                return <Badge bg="secondary">{priority}</Badge>;
        }
    };

    const getStatusBadge = (status: string) => {
        switch (status) {
            case 'pending':
                return <Badge bg="warning">待办</Badge>;
            case 'in progress':
                return <Badge bg="primary">进行中</Badge>;
            case 'completed':
                return <Badge bg="success">已完成</Badge>;
            default:
                return <Badge bg="secondary">{status}</Badge>;
        }
    };

    const getTaskRowClassName = (task: Task) => {
        const dueDate = new Date(task.dueDate);
        const today = new Date();
        const threeDaysFromNow = new Date(today.getTime() + (3 * 24 * 60 * 60 * 1000));
        
        // Clear time to compare only dates
        today.setHours(0, 0, 0, 0);
        threeDaysFromNow.setHours(0, 0, 0, 0);
        dueDate.setHours(0, 0, 0, 0);
        
        if (task.status !== 'completed') {
            if (dueDate < today) {
                return 'table-danger'; // Red for overdue
            } else if (dueDate <= threeDaysFromNow) {
                return 'table-warning'; // Yellow for due within 3 days
            }
        }
        return '';
    };

    const renderTaskTable = () => {
        if (loading) {
            return (
                <div className="text-center my-4">
                    <Spinner animation="border" />
                </div>
            );
        }

        if (error) {
            return <div className="alert alert-danger">{error}</div>;
        }

        // Only show pending and in-progress tasks
        const activeTasks = tasks.filter(task =>
            task.status === 'pending' || task.status === 'in progress'
        );

        if (activeTasks.length === 0) {
            return <div className="erp-placeholder"><FiCheckSquare />暂无待办任务</div>;
        }

        return (
            <Table striped bordered hover responsive>
                <thead>
                    <tr>
                        <th>标题</th>
                        <th>来自</th>
                        <th>状态</th>
                        <th
                            onClick={() => handleSort('priority')}
                            style={{ cursor: 'pointer' }}
                        >
                            Priority{getSortIcon('priority')}
                        </th>
                        <th
                            onClick={() => handleSort('dueDate')}
                            style={{ cursor: 'pointer' }}
                        >
                            Due Date{getSortIcon('dueDate')}
                        </th>
                        <th>Actions</th>
                    </tr>
                </thead>
                <tbody>
                    {activeTasks.map(task => (
                        <tr key={task._id} className={getTaskRowClassName(task)}>
                            <td>
                                {task.title}
                                {task.orderRelated && task.orderNumber && (
                                    <div>
                                        <Badge bg="secondary" className="mt-1">
                                            订单: {task.orderNumber}
                                        </Badge>
                                    </div>
                                )}
                            </td>
                            <td>{task.assignedBy}</td>
                            <td>{getStatusBadge(task.status)}</td>
                            <td>{getPriorityBadge(task.priority)}</td>
                            <td>{new Date(task.dueDate).toLocaleDateString()}</td>
                            <td>
                                <Button
                                    variant="outline-primary"
                                    size="sm"
                                    className="me-1"
                                    onClick={() => handleViewTaskDetails(task)}
                                >
                                    查看详情
                                </Button>
                                {task.status === 'pending' ? (
                                    <Button
                                        variant="outline-info"
                                        size="sm"
                                        onClick={() => handleStartTask(task)}
                                    >
                                        开始任务
                                    </Button>
                                ) : task.status === 'in progress' ? (
                                    <Button
                                        variant="outline-success"
                                        size="sm"
                                        onClick={() => handleMarkComplete(task)}
                                    >
                                        完成任务
                                    </Button>
                                ) : null}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </Table>
        );
    };

    // Add function to fetch messages
    const fetchMessages = async () => {
        try {
            setMessagesLoading(true);
            setMessagesError(null);
            const response = await messageService.getAll();
            const sortedMessages = (response.data as Message[]).slice().sort((a, b) => {
                return new Date(b.postDate || new Date()).getTime() -
                    new Date(a.postDate || new Date()).getTime();
            });
            setMessages(sortedMessages.slice(0, 10)); // Get the 10 most recent messages
            setMessagesLoading(false);
        } catch (err: any) {
            console.error('加载消息失败:', err);
            setMessagesError('加载消息失败');
            setMessagesLoading(false);
        }
    };

    const handleMarkAsRead = async (messageId: string) => {
        if (!currentUser || !currentUser.username) return;
        try {
            await messageService.markAsRead(messageId, currentUser.username);
            // Update local state instead of full refresh
            setMessages((prev: Message[]) => prev.map((msg: Message) => 
                msg._id === messageId 
                    ? { ...msg, readBy: [...(msg.readBy || []), currentUser.username] } 
                    : msg
            ));
        } catch (err) {
            console.error('Failed to mark message as read:', err);
        }
    };

    // Add a function to format the date
    const formatDate = (dateString: string | Date | undefined) => {
        if (!dateString) return 'Unknown date';
        const date = new Date(dateString);
        return date.toLocaleString();
    };

    // Update the getMessageTypeBadge function to handle message types
    const getMessageTypeBadge = (type: string) => {
        switch (type) {
            case 'new order':
                return <Badge bg="success">新订单</Badge>;
            case 'order status change':
                return <Badge bg="info">订单状态变更</Badge>;
            case 'order update':
                return <Badge bg="primary">订单更新</Badge>;
            case 'task related':
                return <Badge bg="dark">任务相关</Badge>;
            case 'inventory record':
                return <Badge style={{ backgroundColor: '#fd7e14' }}>出入库记录</Badge>;
            case 'qc check':
                return <Badge bg="danger">质检结果</Badge>;
            case 'order dispatch':
                return <Badge bg="warning" text="dark">订单发货</Badge>;
            case 'others':
                return <Badge bg="secondary">其他信息</Badge>;
            default:
                return <Badge bg="secondary">{type}</Badge>;
        }
    };

    const renderMessages = () => {
        if (messagesLoading) {
            return (
                <div className="text-center my-4">
                    <Spinner animation="border" />
                </div>
            );
        }

        if (messagesError) {
            return <div className="alert alert-danger">{messagesError}</div>;
        }

        if (messages.length === 0) {
            return <div className="erp-placeholder"><FiInbox />暂无消息</div>;
        }

        return (
            <ListGroup>
                {messages.map((message: Message) => {
                    const isRead = message.readBy?.includes(currentUser?.username);
                    return (
                    <ListGroup.Item
                        key={message._id}
                            className={isRead ? '' : 'fw-bold'}
                        action
                    >
                            <div className="d-flex justify-content-between align-items-center">
                                <div className="flex-grow-1">
                                    {/* 第一行：消息类型、订单号、发送信息 */}
                                    <div className="d-flex align-items-center mb-1 flex-wrap gap-2">
                                        {getMessageTypeBadge(message.messageType)}
                                        {message.orderRelated && message.orderNumber && (
                                            <Badge bg="secondary" pill>
                                                订单: {message.orderNumber}
                                            </Badge>
                                        )}
                                        <span className="text-muted small">
                                            来自: {message.postedBy} · {formatDate(message.postDate)}
                                        </span>
                                    </div>
                                    {/* 第二行：消息内容 */}
                                    <div className="mb-0">
                                        <span className="me-2">{message.messageTitle}</span>
                                        <span className="text-muted fw-normal">{message.messageContent}</span>
                                    </div>
                                </div>
                                <div className="ms-3" style={{ minWidth: '80px', textAlign: 'right' }}>
                                    {!isRead ? (
                                        <Button 
                                            size="sm" 
                                            variant="outline-primary"
                                            className="px-3"
                                            onClick={(e: React.MouseEvent) => {
                                                e.stopPropagation();
                                                if (message._id) handleMarkAsRead(message._id);
                                            }}
                                        >
                                            查收
                                        </Button>
                                    ) : (
                                        <small className="text-muted italic">已读</small>
                                    )}
                                </div>
                        </div>
                    </ListGroup.Item>
                    );
                })}
            </ListGroup>
        );
    };

    const renderOrderProgress = () => {
        if (productionOverviewLoading) {
            return <div className="text-center my-4"><Spinner animation="border" /></div>;
        }
        if (productionOverviewError) {
            return <div className="alert alert-danger">{productionOverviewError}</div>;
        }
        const orders = productionOverview?.orderProgress || [];
        if (orders.length === 0) {
            return <div className="erp-placeholder"><FiLayers />昨天没有订单入库</div>;
        }

        return (
            <div className="d-flex flex-column gap-3">
                {orders.map(order => (
                    <button
                        type="button"
                        key={order.orderId}
                        className="overview-progress-row"
                        onClick={() => navigate(`/EZERP/PM/${order.orderNumber}/Production`)}
                    >
                        <div className="d-flex justify-content-between align-items-start gap-3 mb-2">
                            <div className="text-start">
                                <div className="fw-bold">订单 {order.orderNumber}</div>
                                <div className="text-muted small">
                                    应生产 {order.targetQuantity} · 已完成 {order.completedQuantity}
                                    {order.dueDate ? ` · 交付 ${orderDate(order.dueDate)}` : ''}
                                </div>
                            </div>
                            <Badge bg={order.completedPercent >= 100 ? 'success' : 'primary'}>
                                {order.completedPercent}%
                            </Badge>
                        </div>
                        <div className="overview-progress-track" aria-label={`订单 ${order.orderNumber} 完成进度`}>
                            <div
                                className="overview-progress-completed"
                                style={{ width: `${Math.min(order.completedPercent, 100)}%` }}
                            />
                        </div>
                        <div className="overview-yesterday-track mt-2">
                            <div
                                className="overview-yesterday-semi"
                                style={{ width: `${Math.min(order.yesterday.semiPercent, 100)}%` }}
                                title={`昨日半成品入库 ${order.yesterday.semiQuantity}`}
                            />
                            <div
                                className="overview-yesterday-product"
                                style={{ width: `${Math.min(order.yesterday.productPercent, 100)}%` }}
                                title={`昨日成品入库 ${order.yesterday.productQuantity}`}
                            />
                        </div>
                        <div className="d-flex flex-wrap gap-2 mt-2 small text-muted">
                            <span>昨日半成品 {order.yesterday.semiQuantity} ({order.yesterday.semiPercent}%)</span>
                            <span>昨日成品 {order.yesterday.productQuantity} ({order.yesterday.productPercent}%)</span>
                            {order.yesterday.defectiveQuantity > 0 && (
                                <span className="text-danger">不良品 {order.yesterday.defectiveQuantity}</span>
                            )}
                        </div>
                    </button>
                ))}
            </div>
        );
    };

    const renderTodayInboundChart = () => {
        if (productionOverviewLoading) {
            return <div className="text-center my-4"><Spinner animation="border" /></div>;
        }
        if (productionOverviewError) {
            return <div className="alert alert-danger">{productionOverviewError}</div>;
        }
        const buckets = productionOverview?.todayInbound || [];
        const maxQuantity = Math.max(1, ...buckets.map(bucket => bucket.quantity));
        return (
            <div className="overview-bar-chart">
                {buckets.map(bucket => (
                    <button
                        type="button"
                        key={bucket.type}
                        className="overview-bar-button"
                        onClick={() => setSelectedInboundBucket(bucket)}
                    >
                        <div className="overview-bar-value">{bucket.quantity}</div>
                        <div className="overview-bar-frame">
                            <div
                                className={`overview-bar-fill overview-bar-${bucket.type.toLowerCase()}`}
                                style={{ width: `${Math.max(0, (bucket.quantity / maxQuantity) * 100)}%` }}
                            />
                        </div>
                        <div className="overview-bar-label">{bucket.label}</div>
                    </button>
                ))}
            </div>
        );
    };

    const machiningAlerts = [
        ...(access.todo ? [{ title: '待我处理', content: '本月有 ' + access.todo + ' 份报工待审核或复核',
            action: '/EZERP/Machining?filter=todo', variant: 'primary' }] : []),
        ...(access.returned ? [{ title: '退回修改', content: '本月有 ' + access.returned + ' 份报工需修改',
            action: '/EZERP/Machining?filter=returned', variant: 'warning' }] : [])
    ];
    const inbox = [...machiningAlerts, ...alerts];
    return (
        <div className="erp-overview">
            <header className="erp-heading">
                <h2 className="erp-title">工作总览</h2>
                <div className="erp-shortcuts">
                    <Button variant="light" onClick={() => navigate('/EZERP/Inventory?view=stock')}><FiPackage /> 查询库存</Button>
                    {access.allowed && <Button onClick={() => navigate('/EZERP/Machining')}><FiClipboard />
                        {currentUser.role === 'MACHINING' ? '我的报工' : currentUser.role === 'HR' ? '月度考核' : '报工审核'}
                        <FiChevronRight /></Button>}
                </div>
            </header>
            <SummaryBadge orders={annualOrders} />
            <div className="erp-dashboard">
                <Card>
                    <Card.Header className="d-flex justify-content-between align-items-center">
                        <h5><FiBell />待办提醒 {inbox.length > 0 && <small>{inbox.length}</small>}</h5>
                        <Button variant="outline-secondary" size="sm" onClick={() => { access.refresh(); void fetchRoleAlerts(); }}>
                            <FiRefreshCw /> 刷新
                        </Button>
                    </Card.Header>
                    <Card.Body>
                        {alertsError && <div role="alert" className="text-danger">部分提醒加载失败，请刷新。</div>}
                        {inbox.length === 0 ? (
                            <div className="erp-placeholder"><FiCheckSquare />{annualOrders === undefined ? "正在检查提醒…" : alertsError ? "请稍后重试" : "暂无待办提醒"}</div>
                        ) : (
                            <ListGroup>
                                {inbox.map((alert, index) => (
                                    <ListGroup.Item key={index} className="d-flex justify-content-between align-items-center">
                                        <div>
                                            <Badge bg={alert.variant} className="me-2">{alert.title}</Badge>
                                            {alert.content}
                                        </div>
                                        {alert.action && (
                                            <Button size="sm" variant="outline-primary" onClick={() => navigate(alert.action!)}>
                                                查看
                                            </Button>
                                        )}
                                    </ListGroup.Item>
                                ))}
                            </ListGroup>
                        )}
                    </Card.Body>
                </Card>

                <Card>
                    <Card.Header className="d-flex justify-content-between align-items-center">
                        <h5><FiLayers />订单进度变化</h5>
                        <Button variant="outline-secondary" size="sm" onClick={fetchProductionOverview}>
                            <FiRefreshCw /> 刷新
                        </Button>
                    </Card.Header>
                    <Card.Body>
                        {renderOrderProgress()}
                    </Card.Body>
                </Card>

                <Card>
                    <Card.Header className="d-flex justify-content-between align-items-center">
                        <h5><FiPackage />今日入库</h5>
                        <small className="text-muted">
                            {productionOverview?.dates?.today ? new Date(productionOverview.dates.today).toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai' }) : ''}
                        </small>
                    </Card.Header>
                    <Card.Body>
                        {renderTodayInboundChart()}
                    </Card.Body>
                </Card>

                <Card>
                    <Card.Header className="d-flex justify-content-between align-items-center">
                        <h5><FiCheckSquare />我的任务</h5>
                            <div>
                                <Form.Select
                                    size="sm"
                                    aria-label="任务排序"
                                    value={`${sortField}-${sortDirection}`}
                                    onChange={(e) => {
                                        const [field, direction] = e.target.value.split('-');
                                        setSortField(field as SortField);
                                        setSortDirection(direction as SortDirection);
                                    }}
                                    style={{ width: 'auto', display: 'inline-block' }}
                                    className="me-2"
                                >
                                    <option value="dueDate-asc">截止日期 (最早优先)</option>
                                    <option value="dueDate-desc">截止日期 (最新优先)</option>
                                    <option value="priority-desc">优先级 (最高优先级)</option>
                                    <option value="priority-asc">优先级 (最低优先级)</option>
                                </Form.Select>
                                <Button
                                    variant="outline-secondary"
                                    size="sm"
                                    onClick={fetchUserTasks}
                                >
                                    <FiRefreshCw /> 刷新
                                </Button>
                            </div>
                        </Card.Header>
                        <Card.Body>
                            {renderTaskTable()}
                        </Card.Body>
                    </Card>

                {currentUser && (
                    <Card className="erp-messages">
                            <Card.Header className="d-flex justify-content-between align-items-center">
                                <h5><FiMessageSquare />最近消息</h5>
                                <Button
                                    variant="outline-secondary"
                                    size="sm"
                                    onClick={fetchMessages}
                                >
                                    <FiRefreshCw /> 刷新
                                </Button>
                            </Card.Header>
                            <Card.Body>
                                {renderMessages()}
                            </Card.Body>
                    </Card>
                )}
            </div>

            {/* Task Start Modal */}
            <Modal show={showStartModal} onHide={() => setShowStartModal(false)}>
                <Modal.Header closeButton>
                    <Modal.Title>开始任务: {selectedTask?.title}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form>
                        <Form.Group className="mb-3">
                            <Form.Label>开始消息</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={3}
                                placeholder="请输入开始消息..."
                                value={messageContent}
                                onChange={(e) => setMessageContent(e.target.value)}
                            />
                            <Form.Text className="text-muted">
                                您的消息将在系统中对其他人可见。
                            </Form.Text>
                        </Form.Group>
                    </Form>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowStartModal(false)}>
                        取消
                    </Button>
                    <Button variant="primary" onClick={handleSubmitStart}>
                        开始任务
                    </Button>
                </Modal.Footer>
            </Modal>

            {/* Completion Modal */}
            <Modal show={showCompleteModal} onHide={() => setShowCompleteModal(false)}>
                <Modal.Header closeButton>
                    <Modal.Title>完成任务: {selectedTask?.title}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <Form>
                        <Form.Group className="mb-3">
                            <Form.Label>完成消息</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={3}
                                placeholder="请输入完成消息..."
                                value={completionMessage}
                                onChange={(e) => setCompletionMessage(e.target.value)}
                            />
                            <Form.Text className="text-muted">
                                您的消息将在系统中对其他人可见。
                            </Form.Text>
                        </Form.Group>
                    </Form>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowCompleteModal(false)}>
                        取消
                    </Button>
                    <Button variant="success" onClick={handleSubmitCompletion}>
                        标记为完成
                    </Button>
                </Modal.Footer>
            </Modal>

            <Modal show={!!selectedInboundBucket} onHide={() => setSelectedInboundBucket(null)} size="lg">
                <Modal.Header closeButton>
                    <Modal.Title>{selectedInboundBucket?.label}入库记录</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {!selectedInboundBucket || selectedInboundBucket.records.length === 0 ? (
                        <p className="text-muted mb-0">暂无对应入库记录。</p>
                    ) : (
                        <Table striped bordered hover responsive size="sm">
                            <thead>
                                <tr>
                                    <th>日期</th>
                                    <th>图号</th>
                                    <th>版本</th>
                                    <th>产品名称</th>
                                    <th>数量</th>
                                    <th>入库/操作人</th>
                                    <th>尺寸质检</th>
                                    <th>外观质检</th>
                                    <th>库管确认</th>
                                </tr>
                            </thead>
                            <tbody>
                                {selectedInboundBucket.records.map(record => (
                                    <tr key={`${record.recordId}-${record.designNumber}-${record.itemName}`}>
                                        <td>{new Date(record.createdAt).toLocaleDateString()}</td>
                                        <td>{record.designNumber || '-'}</td>
                                        <td>{normalizeVersion(record.version)}</td>
                                        <td>{record.itemName}</td>
                                        <td>{record.quantity}</td>
                                        <td>{record.inboundBy || '-'}</td>
                                        <td>{record.sizeQCBy || '-'}</td>
                                        <td>{record.appearanceQCBy || '-'}</td>
                                        <td>{record.signedBy || '-'}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setSelectedInboundBucket(null)}>
                        关闭
                    </Button>
                </Modal.Footer>
            </Modal>
        </div>
    );
}
