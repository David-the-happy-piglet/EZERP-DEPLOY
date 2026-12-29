import { NavLink } from 'react-router-dom';
import { Offcanvas } from 'react-bootstrap';
import { FiGrid, FiLayers, FiClipboard, FiFileText, FiPackage, FiUsers, FiTruck,
    FiBox, FiUser, FiUserCheck, FiChevronsLeft, FiChevronsRight, FiX } from 'react-icons/fi';
import Brand from './Brand';

interface Props {
    show: boolean;
    close: () => void;
    canReport: boolean;
    compact: boolean;
    toggle: () => void;
}

export default function MainPageNav({ show, close, canReport, compact, toggle }: Props) {
    const groups = [
        { label: '工作台', items: [
            { label: '总览', path: 'Overview', icon: FiGrid },
            { label: '项目管理', path: 'PM', icon: FiLayers },
            ...(canReport ? [{ label: '机加工考核', path: 'Machining', icon: FiClipboard }] : []),
        ] },
        { label: '业务管理', items: [
            { label: '订单', path: 'Orders', icon: FiFileText },
            { label: '库存', path: 'Inventory', icon: FiPackage },
            { label: '产品', path: 'Product', icon: FiBox },
            { label: '客户', path: 'Customers', icon: FiUsers },
            { label: '供应商', path: 'Suppliers', icon: FiTruck },
        ] },
        { label: '组织与个人', items: [
            { label: '人员', path: 'HR', icon: FiUserCheck },
            { label: '账户', path: 'Account', icon: FiUser },
        ] }
    ];
    return <Offcanvas responsive="lg" show={show} onHide={close} className="erp-panel" aria-label="主菜单">
        <nav id="ezerp-main-nav" aria-label="业务导航">
            <div className="erp-brand-row">
                <Brand />
                <button className="erp-icon d-lg-none" onClick={close} aria-label="关闭菜单"><FiX /></button>
            </div>
            <div className="erp-links">
                {groups.map(group => <section key={group.label}>
                    <div className="erp-group">{group.label}</div>
                    {group.items.map(({ path, label, icon: Icon }) =>
                        <NavLink key={path} to={'/EZERP/' + path} onClick={close} title={label} aria-label={label}>
                            <Icon /><span>{label}</span>
                        </NavLink>)}
                </section>)}
            </div>
            <button className="erp-collapse d-none d-lg-flex" onClick={toggle} aria-label={compact ? '展开菜单' : '收起菜单'}>
                {compact ? <FiChevronsRight /> : <><FiChevronsLeft />收起菜单</>}
            </button>
        </nav>
    </Offcanvas>;
}
