import { Link, useSearchParams } from 'react-router-dom';
import { FiArchive, FiArrowDownLeft, FiArrowUpRight, FiChevronRight, FiList, FiTruck } from 'react-icons/fi';
import InventoryChange from './InventoryChange';
import InventoryRecord from './InventoryRecord';
import InventoryTable from './InventoryTable';
import OrderShipping from './OrderShipping';

const actions = [
    { view: 'stock', label: '查看库存', detail: '按图号、版本与物品类型查询结存', icon: FiArchive },
    { view: 'records', label: '出入库记录', detail: '查询单据，处理质检、签收和财务审核', icon: FiList },
    { view: 'in', label: '入库', detail: '登记物料、加工产品和生产者', icon: FiArrowDownLeft },
    { view: 'out', label: '出库', detail: '登记领用、出库数量与用途', icon: FiArrowUpRight },
    { view: 'shipping', label: '订单发货', detail: '按订单核对产品并登记发货', icon: FiTruck }
];

export default function Inventory() {
    const [params, setParams] = useSearchParams();
    const view = params.get('view');
    const record = params.get('record') || '';
    const onBack = () => setParams({}, { replace: true });
    if (view === 'in' || view === 'out') return <InventoryChange key={view} type={view} onBack={onBack} />;
    if (view === 'records') return <InventoryRecord key={record} recordId={record} onBack={onBack} />;
    if (view === 'stock') return <InventoryTable onBack={onBack} />;
    if (view === 'shipping') return <OrderShipping onBack={onBack} />;

    return <>
        <h2 className="erp-title">库存管理</h2>
        <div className="erp-inventory">
            {actions.map(({ view, label, detail, icon: Icon }) => <Link key={view} to={'?view=' + view}>
                <i><Icon /></i><span><strong>{label}</strong>{detail}</span><FiChevronRight />
            </Link>)}
        </div>
        <p className="erp-caption">入库前由质检人员完成检验，仓库确认出入库单后更新库存。</p>
    </>;
}
