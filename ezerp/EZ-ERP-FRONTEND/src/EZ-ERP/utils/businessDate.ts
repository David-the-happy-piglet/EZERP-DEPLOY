// Production days and date-only order deadlines use the same China calendar.
export function chinaDay(date = new Date()) {
    if (!Number.isFinite(date.getTime())) return '';
    return new Date(date.getTime() + 8 * 3600000).toISOString().slice(0, 10);
}

export function orderDate(value?: string) {
    return (value && chinaDay(new Date(value))) || '—';
}

export function isOverdue(order: { status: string; dueDate?: string }, today = chinaDay()) {
    if (['COMPLETED', 'CANCELLED'].includes(order.status) || !order.dueDate) return false;
    const due = chinaDay(new Date(order.dueDate));
    return !!due && due < today;
}
