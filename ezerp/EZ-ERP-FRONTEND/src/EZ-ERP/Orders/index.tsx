import { useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { hasAnyRole, Role } from '../utils/roles';
import { Card } from 'react-bootstrap';
import OrderTable from './orderTable';
import OrderCreate from './orderCreate';
import OrderDetails from './orderDetails';

export default function Orders() {
    const navigate = useNavigate();
    const { orderNumber } = useParams();
    const currentUser = useSelector((state: any) => state.accountReducer?.currentUser);
    const canManageOrders = hasAnyRole(currentUser, Role.ADMIN, Role.MKT);

    const handleOrderClick = (orderNumber: string) => {
        navigate(`/EZERP/Orders/${orderNumber}`);
    };

    const handleCreateOrder = () => {
        navigate('/EZERP/Orders/new');
    };

    const handleEditOrder = (orderNumber: string) => {
        navigate(`/EZERP/Orders/${orderNumber}/edit`);
    };

    if (orderNumber === 'new') {
        return <OrderCreate />;
    }

    if (orderNumber) {
        return <OrderDetails />;
    }

    return (
        <div className="h-100">
            <Card className="h-100">
                <Card.Header>
                    <h2 className="mb-0">订单</h2>
                </Card.Header>
                <Card.Body className="overflow-auto">
                    <OrderTable
                        onOrderClick={handleOrderClick}
                        onEditOrder={handleEditOrder}
                        onCreateOrder={handleCreateOrder}
                        canManageOrders={canManageOrders}
                    />
                </Card.Body>
            </Card>
        </div>
    );
}
