import { Button, Modal, Form } from "react-bootstrap";
import { useDispatch, useSelector } from "react-redux";
import { setCurrentUser } from "./Account/reducer";
import { hasAnyRole, Role } from "./utils/roles";
import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { FiCalendar, FiLogOut, FiMenu, FiVolume2 } from "react-icons/fi";
import type { RootState } from "./store";
import { getRoleDisplay } from "./utils/translations";
import { authService, messageService } from "./services/api";

export default function WelcomeBadge({ openMenu, menuOpen }: { openMenu: () => void; menuOpen: boolean }) {
    const currentUser = useSelector((state: RootState) => state.accountReducer?.currentUser);
    const dispatch = useDispatch();
    const navigate = useNavigate();

    // State for announcement modal
    const [showAnnouncementModal, setShowAnnouncementModal] = useState(false);
    const [announcementTitle, setAnnouncementTitle] = useState("");
    const [announcementContent, setAnnouncementContent] = useState("");
    const [messageType, setMessageType] = useState("others");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const [leaving, setLeaving] = useState(false);
    const [logoutError, setLogoutError] = useState(false);
    const logout = async () => {
        setLeaving(true);
        try {
            await authService.logout();
            dispatch(setCurrentUser(null));
            navigate("/Login", { replace: true });
        } catch {
            setLeaving(false);
            setLogoutError(true);
        }
    };

    const openAnnouncementModal = () => {
        setAnnouncementTitle("");
        setAnnouncementContent("");
        setMessageType("others");
        setError("");
        setShowAnnouncementModal(true);
    };

    const handleSubmitAnnouncement = async () => {
        if (!currentUser || !announcementTitle.trim() || !announcementContent.trim()) {
            setError("请填写公告标题和内容");
            return;
        }

        try {
            setLoading(true);
            await messageService.create({
                messageType: messageType as "new order" | "order status change" | "order update" | "others",
                messageTitle: announcementTitle,
                messageContent: announcementContent,
                postedBy: currentUser.username,
                orderRelated: false
            });

            setShowAnnouncementModal(false);
            setLoading(false);
            // Could add a success message or notification here
        } catch (err) {
            console.error("Failed to create announcement:", err);
            setError("公告发布失败，请重试。");
            setLoading(false);
        }
    };

    if (!currentUser) {
        return null; // Don't show anything if user is not logged in
    }

    const name = [currentUser.lastName, currentUser.firstName].filter(Boolean).join('') || currentUser.username;
    return (
        <div className="ezerp-welcome-badge">
            <button className="erp-icon erp-menu" aria-label="打开菜单" aria-expanded={menuOpen}
                aria-controls="ezerp-main-nav" onClick={openMenu}><FiMenu /></button>
            <strong className="erp-company">江苏华能节能科技有限公司</strong>
            <span className="erp-short">华能节能</span>
            <div className="erp-actions">
                <span className="erp-today"><FiCalendar />{new Date().toLocaleDateString('zh-CN', {
                    timeZone: 'Asia/Shanghai', month: 'long', day: 'numeric', weekday: 'short'
                })}</span>
                {hasAnyRole(currentUser, Role.ADMIN) && <button onClick={openAnnouncementModal}
                    className="erp-announce" aria-label="发布公告"><FiVolume2 /><span>发布公告</span></button>}
                <div className="erp-identity" title={currentUser.username}>
                    <span aria-hidden="true">{(name).slice(0, 1)}</span>
                    <div>{name}<small>{getRoleDisplay(currentUser.role)}</small></div>
                </div>
                <button id="ezerp-signout-btn" className="erp-icon" title="退出登录" aria-label="退出登录"
                    disabled={leaving} onClick={logout}><FiLogOut /></button>
            </div>
            {logoutError && <span className="erp-logout-error" role="alert">退出失败，请检查网络后重试。</span>}

            {/* Announcement Modal */}
            <Modal show={showAnnouncementModal} onHide={() => setShowAnnouncementModal(false)}>
                <Modal.Header closeButton>
                    <Modal.Title>发布公告</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {error && <div className="alert alert-danger">{error}</div>}

                    <Form>
                        <Form.Group className="mb-3">
                            <Form.Label>公告类型</Form.Label>
                            <Form.Select
                                value={messageType}
                                onChange={(e) => setMessageType(e.target.value)}
                            >
                                <option value="others">一般公告</option>
                                <option value="new order">订单相关</option>
                                <option value="order status change">订单状态变更</option>
                                <option value="order update">系统更新</option>
                            </Form.Select>
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>公告标题*</Form.Label>
                            <Form.Control
                                type="text"
                                placeholder="请输入标题"
                                value={announcementTitle}
                                onChange={(e) => setAnnouncementTitle(e.target.value)}
                                required
                            />
                        </Form.Group>

                        <Form.Group className="mb-3">
                            <Form.Label>公告内容*</Form.Label>
                            <Form.Control
                                as="textarea"
                                rows={4}
                                placeholder="请输入公告内容"
                                value={announcementContent}
                                onChange={(e) => setAnnouncementContent(e.target.value)}
                                required
                            />
                        </Form.Group>
                    </Form>
                </Modal.Body>
                <Modal.Footer>
                    <Button variant="secondary" onClick={() => setShowAnnouncementModal(false)}>
                        取消
                    </Button>
                    <Button
                        variant="primary"
                        onClick={handleSubmitAnnouncement}
                        disabled={loading}
                    >
                        {loading ? "发布中..." : "发布公告"}
                    </Button>
                </Modal.Footer>
            </Modal>
        </div>
    )
}