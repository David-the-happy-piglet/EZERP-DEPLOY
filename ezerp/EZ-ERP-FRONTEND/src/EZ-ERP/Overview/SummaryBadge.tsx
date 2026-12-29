import { chinaDay } from '../utils/businessDate';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { FiFileText, FiClock, FiCheckCircle, FiPieChart, FiChevronRight } from 'react-icons/fi';
import type { RootState } from '../store';
import type { Order } from '../types';

export default function SummaryBadge({ orders }: { orders?: Order[] | null }) {
    const user = useSelector((state: RootState) => state.accountReducer.currentUser);
    const allowed = !!user && ['ADMIN', 'PMANAGER', 'MKT'].includes(user.role);
    const year = chinaDay().slice(0, 4);
    if (!allowed) return null;
    if (orders === null) return <div className="alert alert-warning">年度订单加载失败，<Link to="/EZERP/Orders">查看订单列表</Link></div>;
    if (!orders) return <div className="erp-placeholder" role="status">正在加载年度订单…</div>;
    const annual = orders.filter(order => order.createdAt && Number.isFinite(Date.parse(order.createdAt))
        && chinaDay(new Date(order.createdAt)).startsWith(year));
    const total = annual.length;
    const done = annual.filter(o => o.status === 'COMPLETED').length;
    const active = annual.filter(o => !['COMPLETED', 'CANCELLED'].includes(o.status)).length;
    const stats = [
        { label: '全部订单', value: total, Icon: FiFileText, filter: '' },
        { label: '进行中', value: active, Icon: FiClock, filter: '&status=IN_PROGRESS' },
        { label: '已完成', value: done, Icon: FiCheckCircle, filter: '&status=COMPLETED' },
        { label: '完成率', value: total ? Math.round(done * 100 / total) + '%' : '—', Icon: FiPieChart }
    ];
    return <div className="erp-stats">
        {stats.map(({ label, value, Icon, filter }) => {
            const content = <><i><Icon /></i><span>{year} 年 · {label}<strong>{value}</strong></span></>;
            return filter !== undefined ?
                <Link key={label} to={'/EZERP/Orders?year=' + year + filter}>{content}<FiChevronRight /></Link> :
                <div key={label}>{content}</div>;
        })}
    </div>;
}
