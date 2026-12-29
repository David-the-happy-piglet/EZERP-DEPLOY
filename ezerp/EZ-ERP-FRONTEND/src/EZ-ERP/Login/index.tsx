import { useState } from 'react';
import { Button, Form, Spinner } from 'react-bootstrap';
import { FiArrowRight, FiEye, FiEyeOff, FiLock, FiUser } from 'react-icons/fi';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { setCurrentUser } from '../Account/reducer';
import { authService } from '../services/api';
import Brand from '../Brand';
import './login.css';

export default function Login() {
    const [credentials, setCredentials] = useState({ username: '', password: '' });
    const [visible, setVisible] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const from = useLocation().state?.from;
    const login = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setError('');
        setBusy(true);
        try {
            const response = await authService.login({ ...credentials, username: credentials.username.trim() });
            if (response.status === 200 && response.data.user) {
                dispatch(setCurrentUser(response.data.user));
                navigate(typeof from === 'string' && from.startsWith('/EZERP/') ? from : '/EZERP/Overview', { replace: true });
            } else setError('用户名或密码有误，请重新输入。');
        } catch {
            setError('暂时无法连接 ERP，请检查网络后重试。');
        } finally { setBusy(false); }
    };

    return <main className="erp-login">
        <section className="login-art">
            <Brand />
            <img src="/machined-part.svg" alt="" />
            <div>江苏华能节能科技有限公司</div>
        </section>
        <section className="login-body">
            <Form onSubmit={login}>
                <h1>登录工作台</h1>
                <p>请使用公司分配的 ERP 账号登录</p>
                <Form.Label htmlFor="erp-username">用户名</Form.Label>
                <div className="login-field">
                    <FiUser />
                    <input autoComplete="username" required value={credentials.username} id="erp-username" placeholder="用户名"
                        onChange={e => setCredentials({ ...credentials, username: e.target.value })} />
                </div>
                <Form.Label htmlFor="erp-password">密码</Form.Label>
                <div className="login-field">
                    <FiLock />
                    <input required autoComplete="current-password" type={visible ? 'text' : 'password'}
                        value={credentials.password} id="erp-password" placeholder="密码"
                        onChange={e => setCredentials({ ...credentials, password: e.target.value })} />
                    <button type="button" className="erp-icon" onClick={() => setVisible(!visible)}
                        aria-label={visible ? '隐藏密码' : '显示密码'}>{visible ? <FiEyeOff /> : <FiEye />}</button>
                </div>
                {error && <div className="login-error" role="alert">{error}</div>}
                <Button type="submit" id="erp-signin-btn" className="w-100" disabled={busy}>
                    {busy ? <Spinner size="sm" /> : <>登录 <FiArrowRight /></>}
                </Button>
            </Form>
        </section>
    </main>;
}
