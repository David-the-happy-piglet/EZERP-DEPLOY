export const getOrderStatusDisplay = (status: string) => {
    switch (status) {
        case 'BIDDING': return '投标中';
        case 'PENDING': return '待处理';
        case 'PROCESSING': return '处理中';
        case 'SHIPPED': return '已发货';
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

export const getRoleDisplay = (role: string) => {
    switch (role) {
        case 'ADMIN': return '管理员';
        case 'ASSISTANT': return '助理';
        case 'MKT': return '营销';
        case 'PMANAGER': return '生产经理';
        case 'CUTTING': return '线切割';
        case 'MACHINING': return '机加工';
        case 'QC': return '质检';
        case 'PLATING': return '电镀';
        case 'TEMPERING': return '热处理';
        case 'FINANCE': return '财务';
        case 'HR': return '人力资源';
        case 'INVENTORY': return '仓库管理';
        case 'OTHER': return '其他';
        case 'GUEST': return '访客';
        default: return role;
    }
};

