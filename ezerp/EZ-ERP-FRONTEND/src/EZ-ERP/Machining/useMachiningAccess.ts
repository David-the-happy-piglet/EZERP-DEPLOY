import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import type { RootState } from '../store';
import { machining, type Access } from './api';
import { chinaDay } from '../utils/businessDate';

export function useMachiningAccess() {
    const { pathname } = useLocation();
    const user = useSelector((state: RootState) => state.accountReducer.currentUser);
    const [revision, setRevision] = useState(0);
    const [result, setResult] = useState<Access & { id: string }>();
    const home = pathname.endsWith('/Overview');
    const direct = !!user && ['ADMIN', 'HR', 'MACHINING'].includes(user.role);
    useEffect(() => {
        if (!user || user.role === 'GUEST' || (direct && !home)) return;
        let active = true;
        machining.access(home ? chinaDay().slice(0, 7) : undefined).then(({ data }) => {
            if (active) setResult({ ...data, id: user.id });
        }).catch(() => { if (active) setResult(undefined); });
        return () => { active = false; };
    }, [user, direct, home, pathname, revision]);
    const access = user && result?.id === user.id && user.role !== 'GUEST' ? result : undefined;
    return { ...access, refresh: () => setRevision(x => x + 1), allowed: direct || !!access?.allowed };
}
