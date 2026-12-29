import { Navigate, Route, Routes } from "react-router-dom";
import WelcomeBadge from "./WelcomeBadge";
import Overview from "./Overview";
import MainPageNav from "./MainPageNav";
import './style.css';
import { lazy, Suspense, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useMachiningAccess } from "./Machining/useMachiningAccess";

const ProjectManagement = lazy(() => import("./PM"));
const ProductionProgress = lazy(() => import("./PM/ProductionProgress"));
const Inventory = lazy(() => import("./Inventory"));
const OrderCreate = lazy(() => import("./Orders/orderCreate"));
const OrderEdit = lazy(() => import("./Orders/orderEdit"));
const ProductManagement = lazy(() => import("./Product"));
const Orders = lazy(() => import("./Orders"));
const Customer = lazy(() => import("./Customer"));
const SupplierManagement = lazy(() => import("./Supplier"));
const HumanResource = lazy(() => import("./HumanResource"));
const Account = lazy(() => import("./Account"));
const Machining = lazy(() => import("./Machining"));

export default function EZ_ERP() {
    const { pathname } = useLocation();
    const [menu, setMenu] = useState(false);
    const [compact, setCompact] = useState(false);
    const access = useMachiningAccess();
    useEffect(() => {
        setMenu(false);
        window.scrollTo(0, 0);
    }, [pathname]);

    return (
        <div id="ezerp" className={'ezerp-container' + (compact ? ' is-compact' : '')}>
            <WelcomeBadge openMenu={() => setMenu(true)} menuOpen={menu} />
            <MainPageNav show={menu} close={() => setMenu(false)} canReport={access.allowed}
                compact={compact} toggle={() => setCompact(!compact)} />
            <main id="ezerp-content" className="ezerp-main-content">
                <Suspense fallback={<div className="erp-loading" role="status">正在加载…</div>}>
                    <Routes>
                        <Route path="Overview/*" element={<Overview access={access} />} />
                        <Route path="" element={<Navigate to="Overview" />} />
                        <Route path="Orders/*" element={<Orders />} />
                        <Route path="Orders/:orderNumber" element={<Orders />} />
                        <Route path="Orders/:orderNumber/edit" element={<OrderEdit />} />
                        <Route path="Orders/new" element={<OrderCreate />} />
                        <Route path="PM" element={<ProjectManagement />} />
                        <Route path="PM/:orderNumber/Production" element={<ProductionProgress />} />
                        <Route path="Customers/*" element={<Customer />} />
                        <Route path="Suppliers/*" element={<SupplierManagement />} />
                        <Route path="Product" element={<ProductManagement />} />
                        <Route path="Account/*" element={<Account />} />
                        <Route path="HR/*" element={<HumanResource />} />
                        <Route path="Inventory/*" element={<Inventory />} />
                        <Route path="Machining" element={<Machining />} />
                        <Route path="*" element={<Navigate to="/EZERP/Overview" replace />} />
                    </Routes>
                </Suspense>
            </main>
        </div>
    );
}
