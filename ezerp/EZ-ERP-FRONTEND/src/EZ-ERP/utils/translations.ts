import type { UserRole } from './roles';

export const getOrderStatusDisplay = (status: string) => {
    switch (status) {
        case 'BIDDING': return '投标中';
        case 'PENDING': return '待处理';
        case 'PROCESSING': return '处理中';
        case 'SHIPPED': return '生产中';
        case 'IN_PROGRESS': return '进行中';
        case 'CANCELLED': return '已取消';
        case 'COMPLETED': return '已完成';
        default: return status;
    }
};

export const getPaymentStatusDisplay = (status: string) => {
    switch (status) {
        case 'PENDING': return '待支付';
        case 'PAID': return '已支付';
        case 'FAILED': return '支付失败';
        case 'REFUNDED': return '已退款';
        default: return status;
    }
};

const roleLabels: Record<UserRole, string> = {
    ADMIN: '管理员',
    ASSISTANT: '助理',
    MKT: '营销',
    PMANAGER: '项目经理',
    CUTTING: '线切割',
    MACHINING: '机加工',
    QC: '质检',
    PLATING: '电镀',
    TEMPERING: '热处理',
    FINANCE: '财务',
    HR: '人力资源',
    INVENTORY: '仓库管理',
    OTHER: '其他',
    GUEST: '访客',
};

export const getRoleDisplay = (role: string) =>
    Object.prototype.hasOwnProperty.call(roleLabels, role) ? roleLabels[role as UserRole] : role;
