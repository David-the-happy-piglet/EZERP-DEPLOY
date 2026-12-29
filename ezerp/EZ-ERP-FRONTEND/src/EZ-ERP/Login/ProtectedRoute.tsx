import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Navigate, useLocation } from 'react-router-dom';
import { setCurrentUser } from '../Account/reducer';
import { authService } from '../services/api';
import type { RootState } from '../store';

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
    const { checked, currentUser } = useSelector((state: RootState) => state.accountReducer);
    const dispatch = useDispatch();
    const { pathname, search } = useLocation();
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (checked || failed) return;
        let active = true;
        authService.getCurrentUser().then(({ data }) => {
            if (active) dispatch(setCurrentUser(data.user));
        }).catch(error => {
            if (!active) return;
            if ([401, 404].includes(error.response?.status)) dispatch(setCurrentUser(null));
            else setFailed(true);
        });
        return () => { active = false; };
    }, [checked, failed, dispatch]);
    if (!checked) return <div className="erp-loading" role="status">
        {failed ? <>暂时无法连接 ERP <button className="btn btn-link" onClick={() => setFailed(false)}>重试</button></> : '正在恢复登录…'}
    </div>;
    return currentUser ? <>{children}</> : <Navigate to="/Login" state={{ from: pathname + search }} replace />;
}
