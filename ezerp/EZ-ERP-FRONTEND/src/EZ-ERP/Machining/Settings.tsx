import { useState } from 'react';
import { Alert, Button, Form, Modal } from 'react-bootstrap';
import { getRoleDisplay } from '../utils/translations';
import { failure, machining, nameOf } from './api';
import type { Employee, Month, Save } from './api';

interface Props {
    data: Month; employee: Employee; assignment: boolean; close: () => void; save: Save;
}
export default function Settings({ data, employee, assignment, close, save }: Props) {
    const [leader, setLeader] = useState(employee.leaderId);
    const [accountant, setAccountant] = useState(employee.accountantId);
    const [year, month] = data.month.split('-').map(Number);
    const maxHours = new Date(Date.UTC(year, month, 0)).getUTCDate() * 24;
    const [hours, setHours] = useState(String(employee.attendance?.hours ?? ''));
    const [source, setSource] = useState(employee.attendance?.source || '');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    async function submit() {
        setBusy(true);
        try {
            if (assignment) {
                await save(() => machining.assign(employee.id, leader, accountant), '审核分工已更新');
            } else {
                await save(() => machining.attendance(employee.id, data.month, Number(hours), source), '已更新该月实际出勤工时');
            }
        } catch (e) { setError(failure(e)); } finally { setBusy(false); }
    }
    const choices = data.approvers.filter(p => p.id !== employee.id);
    const options = (exclude: string) => choices.map(p => <option value={p.id} key={p.id} disabled={p.id === exclude}>
        {nameOf(p)} {getRoleDisplay(p.role)}
    </option>);
    return <Modal show centered onHide={busy ? undefined : close} className="mc-dialog">
        <Modal.Header closeButton={!busy}><Modal.Title>{assignment ? '设置审核分工' : '登记实际出勤'}</Modal.Title></Modal.Header>
        <Modal.Body>
            <b>{nameOf(employee)}</b> {!assignment && data.month}
            <Form id="mc-config" onSubmit={e => { e.preventDefault(); void submit(); }}>
                {assignment ? <>
                    <Form.Label className="mt-3" htmlFor="mc-lead">审核人</Form.Label>
                    <Form.Select id="mc-lead" required value={leader} onChange={e => setLeader(e.target.value)}>
                        <option value="">选择审核人</option>{options(accountant)}
                    </Form.Select>
                    <Form.Label className="mt-3" htmlFor="mc-cost">复核人（可选）</Form.Label>
                    <Form.Select id="mc-cost" value={accountant} onChange={e => setAccountant(e.target.value)}>
                        <option value="">无需二次复核</option>{options(leader)}
                    </Form.Select>
                    <p className="mc-help mt-3 mb-0">审核人负责审核日报、核对质检。选了复核人后，须复核通过才计入月报。调整立即适用于待处理的日报，不改变人员职务。</p>
                </> : <>
                    <Form.Label className="mt-3" htmlFor="mc-hours">已核实的月实际出勤工时（小时）</Form.Label>
                    <Form.Control id="mc-hours" type="number" required step="any" min={0} max={maxHours} value={hours}
                        onChange={e => setHours(e.target.value)} />
                    <Form.Label className="mt-3" htmlFor="mc-source">核对依据</Form.Label>
                    <Form.Control id="mc-source" required maxLength={120} value={source} placeholder="填写凭据或核对说明"
                        onChange={e => setSource(e.target.value)} />
                    <p className="mc-help mt-3 mb-0">当月最多 {maxHours} 小时，请录入核实后的实际出勤。不根据产量或班次推算，出勤为零时不计算绩效比例。</p>
                    {employee.attendance && <small>上次登记人 {employee.attendance.updatedBy}</small>}
                </>}
            </Form>
            {error && <Alert variant="danger" className="mt-3 mb-0">{error}</Alert>}
        </Modal.Body>
        <Modal.Footer>
            <Button variant="outline-secondary" disabled={busy} onClick={close}>取消</Button>
            <Button type="submit" form="mc-config" disabled={busy}>保存</Button>
        </Modal.Footer>
    </Modal>;
}
