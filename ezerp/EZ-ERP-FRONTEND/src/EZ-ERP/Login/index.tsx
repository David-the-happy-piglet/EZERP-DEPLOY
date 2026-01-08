import { useState } from "react";
import { Button, Form } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { setCurrentUser } from "../Account/reducer";
import { authService } from "../services/api";

interface LoginResponse {
    message?: string;
    user?: any;
}

export default function Login() {
    const [credentials, setCredentials] = useState({
        username: "",
        password: ""
    });
    const [error, setError] = useState("");
    const dispatch = useDispatch();
    const navigate = useNavigate();

    const login = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            const response = await authService.login(credentials);
            console.log("Login response:", response);

            if (response.status === 200) {
                const user = (response.data as LoginResponse).user;
                console.log("User data:", user);
                dispatch(setCurrentUser(user));
                navigate("/EZERP/Overview");
            } else {
                setError((response.data as LoginResponse).message || "登录失败：账户或密码错误");
            }
        } catch (err: any) {
            console.error("Login error:", err);
            setError(err.response?.data?.message || "登录失败：请检查账户和密码后重试");
        }
    };

    return (
        <div className="d-flex flex-column align-items-center justify-content-center min-vh-100 w-100 text-center">
            <h1 className="mb-4 text-nowrap w-100">江苏华能节能科技有限公司</h1>
            <hr className="mb-4 w-100" />
            <div style={{ maxWidth: "400px", width: "100%" }}>
                {error && <div className="text-danger mb-3">{error}</div>}
                <Form onSubmit={login}>
                    <h5 className="mb-3">请输入用户名</h5>
                    <Form.Control
                        value={credentials.username}
                        onChange={(e) => setCredentials({ ...credentials, username: e.target.value })}
                        id="erp-username"
                        placeholder="用户名"
                        className="mb-4 text-center" />

                    <h5 className="mb-3">请输入密码</h5>
                    <Form.Control
                        value={credentials.password}
                        onChange={(e) => setCredentials({ ...credentials, password: e.target.value })}
                        id="erp-password"
                        placeholder="密码"
                        type="password"
                        className="mb-4 text-center" />

                    <Button type="submit" id="erp-signin-btn" className="w-100 mt-3 bg-success border-0 py-2">
                        登录
                    </Button>
                </Form>
            </div>
        </div>
    );
}