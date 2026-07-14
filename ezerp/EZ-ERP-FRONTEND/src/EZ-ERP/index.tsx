import { Navigate, Route, Routes } from "react-router-dom";
import WelcomeBadge from "./WelcomeBadge";
import Account from "./Account";
import Customer from "./Customer";
import SupplierManagement from "./Supplier";
import Orders from "./Orders";
import Overview from "./Overview";
import MainPageNav from "./MainPageNav";
import ProtectedRoute from "./Login/ProtectedRoute";
import HumanResource from "./HumanResource";
import ProjectManagement from "./PM";
import ProductionProgress from "./PM/ProductionProgress";
import Inventory from "./Inventory";
import './style.css';
import OrderCreate from "./Orders/orderCreate";
import OrderEdit from "./Orders/orderEdit";
import ProductManagement from "./Product";

export default function EZ_ERP() {
    return (
        <div id="ezerp" className="ezerp-container">

            <WelcomeBadge />


            <div className="ezerp-main-container">

                <MainPageNav />


                <div id="ezerp-content" className="ezerp-main-content">
                    <Routes>
                        <Route path="Overview/*" element={<ProtectedRoute><Overview /></ProtectedRoute>} />
                        <Route path="" element={<Navigate to="Overview" />} />
                        <Route path="Orders/*" element={<ProtectedRoute><Orders /></ProtectedRoute>} />
                        <Route path="Orders/:orderNumber" element={<ProtectedRoute><Orders /></ProtectedRoute>} />
                        <Route path="Orders/:orderNumber/edit" element={<ProtectedRoute><OrderEdit /></ProtectedRoute>} />
                        <Route path="Orders/new" element={<ProtectedRoute><OrderCreate /></ProtectedRoute>} />
                        <Route path="PM" element={<ProtectedRoute><ProjectManagement /></ProtectedRoute>} />
                        <Route path="PM/:orderNumber/Production" element={<ProtectedRoute><ProductionProgress /></ProtectedRoute>} />
                        <Route path="Customers/*" element={<ProtectedRoute><Customer /></ProtectedRoute>} />
                        <Route path="Suppliers/*" element={<ProtectedRoute><SupplierManagement /></ProtectedRoute>} />
                        <Route path="Product" element={<ProtectedRoute><ProductManagement /></ProtectedRoute>} />
                        <Route path="Account/*" element={<ProtectedRoute><Account /></ProtectedRoute>} />
                        <Route path="HR/*" element={<ProtectedRoute><HumanResource /></ProtectedRoute>} />
                        <Route path="Inventory/*" element={<ProtectedRoute><Inventory /></ProtectedRoute>} />
                    </Routes>
                </div>
            </div>
        </div>
    )
}
