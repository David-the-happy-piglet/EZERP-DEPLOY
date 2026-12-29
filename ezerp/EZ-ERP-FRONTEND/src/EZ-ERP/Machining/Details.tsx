import { Link } from 'react-router-dom';
import { FiCheck, FiExternalLink } from 'react-icons/fi';
import { useEffect, useState } from 'react';
import { Alert, Button, Form, Modal, Spinner, Table } from 'react-bootstrap';
import { failure, hours, machining, machineMinutes, mayReview, nameOf, percent, productSource, statuses } from './api';
import { chinaDay } from '../utils/businessDate';
import type { Daily, Employee, Person, Receipt, Save } from './api';

const local = (date: string) => new Date(date).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai', hour12: false, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
});
interface Props {
    day: Daily; employee: Employee; actor: Person; close: () => void; save: Save;
}

function ReceiptLink({ id }: { id: string }) {
    return <Link target="_blank" rel="noopener" to={'/EZERP/Inventory?view=records&record=' + encodeURIComponent(id)}>
        {id} <FiExternalLink aria-label="打开原单" />
    </Link>;
}

function Progress({ day, employee }: Pick<Props, 'day' | 'employee'>) {
    const submitted = day.history.map(h => h.action).lastIndexOf('submitted');
    const withCost = day.status === 'approved'
        ? day.history.slice(submitted).some(h => h.action === 'reviewed')
        : !!employee.accountantId || day.status === 'reviewed';
    const stages = ['员工报工', '报工审核', ...(withCost ? ['报工复核'] : []), '计入月报'];
    const current = day.status === 'approved' ? stages.length : day.status === 'reviewed' ? 2 : day.status === 'submitted' ? 1 : 0;
    if (day.status === 'returned') stages[0] = '员工修改';
    return <ol className="mc-flow" aria-label="报工流程">
        {stages.map((label, i) => <li key={label} className={i < current ? 'done' : i === current ? 'now' : ''}
            aria-current={i === current ? 'step' : undefined}>
            <i>{i < current ? <FiCheck /> : i + 1}</i>{label}
        </li>)}
    </ol>;
}

function Inspections({ day, save, close }: Pick<Props, 'day' | 'save' | 'close'>) {
    const [options, setOptions] = useState<Receipt[]>();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [comment, setComment] = useState('');
    const [ids, setIds] = useState<string[]>([]);
    useEffect(() => {
        let active = true;
        machining.receipts(day._id).then(({ data }) => {
            if (!active) return;
            setOptions(data);
            setIds(data.filter(x => day.inspections.some(r => r.recordId === x.recordId)).map(x => x.recordId));
        }).catch(e => { if (active) setError(failure(e)); });
        return () => { active = false; };
    }, [day]);
    const selected = options?.filter(r => ids.includes(r.recordId)) || [];
    const good = selected.reduce((sum, x) => sum + x.passed, 0);
    const count = good + selected.reduce((sum, x) => sum + x.rejected, 0);
    const low = count > 0 && good * 100 < count * 98;
    async function submit() {
        setBusy(true);
        try {
            await save(() => machining.quality(day, ids, comment), '质检结果已核对');
        } catch (e) { setError(failure(e)); } finally { setBusy(false); }
    }
    return <>
        <Modal.Header closeButton={!busy}><Modal.Title>核对质检 {day.date}</Modal.Title></Modal.Header>
        <Modal.Body>
            <p className="mc-help">仅列出同一生产者、图号和版本，已完成尺寸和外观质检的原始入库单。范围为生产日前 7 天至后 31 天。按整单勾选，已占用的入库单不可重复使用。</p>
            <div className="mc-summary mb-3">
                <span>报工 <b>{day.quantity}</b> 件</span>
                <span>已选 <b>{count}</b> 件</span>
                <span>合格 <b>{good}</b> 件</span>
                <span>合格率 <b>{count ? percent(100 * good / count) : '—'}</b></span>
            </div>
            {!options && !error && <Spinner size="sm" />}
            {options?.length === 0 && <Alert variant="secondary">暂无匹配入库单。请核对生产者账号、产品版本和两道质检状态。</Alert>}
            {count > 0 && count !== day.quantity && <p className="mc-warn" role="status">
                {count > day.quantity ? '超出报工数量 ' : '还差 '}{Math.abs(count - day.quantity)} 件，请核对所选单据。</p>}
            {options?.map(x => <div className="mc-receipt" key={x.recordId}><label className="mc-job">
                <input className="form-check-input me-2" type="checkbox" checked={ids.includes(x.recordId)}
                    onChange={e => setIds(e.target.checked ? [...ids, x.recordId] : ids.filter(id => id !== x.recordId))} />
                <span className="me-auto">{chinaDay(new Date(x.date))} {x.designNumber} {x.version}
                    <small>{day.periods.flatMap(p => p.rows).find(r => r.orderId && r.orderId === x.orderId)?.orderNumber || (x.orderId ? '已关联订单' : '未关联订单')}</small></span>
                <span>合格 {x.passed} 件 不良 {x.rejected} 件</span>
            </label><ReceiptLink id={x.recordId} /></div>)}
            {low && <Alert variant="warning" className="mt-3">合格率低于 98%，请填写复核意见。工时仍按加工总数计算。</Alert>}
            <Form.Control className="mt-3" maxLength={500} placeholder={low ? '复核意见（必填）' : '复核意见（选填）'}
                value={comment} onChange={e => { setError(''); setComment(e.target.value); }} />
        </Modal.Body>
        <Modal.Footer>
            {error && <Alert variant="danger" className="w-100 mb-2">{error}</Alert>}
            <Button variant="outline-secondary" onClick={close} disabled={busy}>返回明细</Button>
            <Button disabled={busy || !count || count !== day.quantity || (low && !comment.trim())} onClick={submit}>确认质检</Button>
        </Modal.Footer>
    </>;
}

export default function Details({ day, employee, actor, close, save }: Props) {
    const [comment, setComment] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const [quality, setQuality] = useState(false);
    const review = mayReview(day, employee, actor.id);
    const canApprove = day.status !== 'reviewed' ||
        (employee.accountantId === actor.id && day.history[day.history.length - 1]?.by !== actor.id);
    const final = day.status === 'approved' && employee.leaderId === actor.id;
    const ownDraft = day.status === 'draft' && actor.id === day.employeeId && !day.history.some(e => e.action === 'returned');
    const forward = day.status === 'submitted' && !!employee.accountantId;
    async function action(verb: 'approve' | 'return' | 'delete') {
        if (verb === 'return' && !comment.trim()) { setError('请填写退回原因，便于员工修改。'); return; }
        if (final && verb === 'return' && !window.confirm('退回后该日报将移出月度统计，关联的质检单将被释放。确认退回？')) return;
        if (verb === 'delete' && !window.confirm('确认删除这份未提交的草稿？')) return;
        setBusy(true);
        try {
            if (verb === 'delete') await save(() => machining.remove(day), '草稿已删除');
            else await save(() => machining.review(day, verb, comment),
                verb === 'return' ? '已退回员工修改' : forward ? '已送报工复核' : '报工已通过');
        } catch (e) { setError(failure(e)); } finally { setBusy(false); }
    }
    return <Modal show size="xl" scrollable fullscreen="lg-down" className="mc-dialog"
        onHide={busy ? undefined : quality ? () => setQuality(false) : close}>
        {quality ? <Inspections day={day} save={save} close={() => setQuality(false)} /> : <>
            <Modal.Header closeButton={!busy}>
                <Modal.Title>{day.date} {nameOf(employee)} <span className={'mc-pill ' + day.status}>{statuses[day.status]}</span></Modal.Title>
            </Modal.Header>
            <Modal.Body>
                <Progress day={day} employee={employee} />
                <div className="mc-summary">
                    <span>加工 <b>{day.quantity}</b> 件</span>
                    <span>有效工时 <b>{hours(day.minutes)}</b> 小时</span>
                    <span>合格率 <b>{day.quality && day.quantity ? percent(day.quality.passed * 100 / day.quantity) : day.status === 'approved' && day.quantity ? '待核对' : '—'}</b></span>
                </div>
                <details className="mc-help mt-3"><summary>有效工时如何计算？</summary>各机台的加工件数 ×（加工＋装夹）÷ 每次装夹件数，再加换刀和等机时间。每段合计除以该段机台数，最后累加各段工时。</details>
                {day.periods.map((p, i) => <section className="mc-block" key={i}>
                    <div className="mc-bar"><b>时段 {i + 1}</b> {p.start} – {p.end}&emsp;{p.rows.length} 台
                        <span className="ms-auto">折算 {hours(p.minutes)} 小时</span></div>
                    <Table responsive className="mc-detail mb-0">
                        <thead><tr><th>机台</th><th>图号 / 订单</th><th>批次</th><th>加工件数</th><th>件/次</th>
                            <th>加工 分/次</th><th>装夹 分/次</th><th>换刀 分</th><th>等机 分</th><th>合计 分</th></tr></thead>
                        <tbody>{p.rows.map(row => <tr key={row.machine}>
                            <td data-label="机台">{row.machine}</td><td data-label="图号 / 订单">{row.designNumber} {row.version} {row.name}<small>{productSource(row)}</small></td>
                            <td data-label="批次">{row.batchSize > 100 ? '批产' : '打样'} {row.batchSize} 套</td><td data-label="加工件数">{row.pieces}</td>
                            <td data-label="件/次">{row.perCycle}</td><td data-label="加工 分/次">{row.process}</td><td data-label="装夹 分/次">{row.clamp}</td><td data-label="换刀 分">{row.tool}</td>
                            <td data-label="等机 分">{row.wait}<small>{row.confirmedBy}</small></td><td data-label="合计 分">{machineMinutes(row).toFixed(2)}</td>
                        </tr>)}</tbody>
                    </Table>
                </section>)}
                {day.note && <p className="mt-3 text-break">员工备注 {day.note}</p>}
                {day.inspections.map(r => <div key={r.recordId} className="mt-2 text-break">入库单 <ReceiptLink id={r.recordId} /> {r.designNumber} {r.version} 合格 {r.passed} 件 不良 {r.rejected} 件</div>)}
                <h6 className="mt-4">处理记录</h6>
                {day.history.map((h, i) => <div className="mc-log" key={i}>
                    <time>{local(h.at)}</time> {h.name} {({ draft: '保存草稿', submitted: '提交审核', reviewed: '审核通过，待复核',
                        returned: '退回修改', approved: '通过', quality: '核对质检' })[h.action]} {h.comment}
                </div>)}
            </Modal.Body>
            <Modal.Footer>
                {error && <Alert variant="danger" className="w-100 mb-2">{error}</Alert>}
                {(review || final) && <>
                    <Form.Control aria-label="审核意见" placeholder={final ? '如需退回，请填写原因' : '审核意见（退回时必填）'} className="mc-search"
                        maxLength={500} value={comment} onChange={e => { setError(''); setComment(e.target.value); }} />
                    <Button disabled={busy} variant="outline-danger" onClick={() => action('return')}>退回修改</Button>
                </>}
                {ownDraft && <Button variant="outline-danger" className="me-auto" onClick={() => action('delete')} disabled={busy}>删除草稿</Button>}
                {review && !canApprove && <span className="mc-warn">请分配其他复核人或退回重报。</span>}
                {review && canApprove && <Button disabled={busy} onClick={() => action('approve')}>{forward ? '通过并送复核' : day.status === 'reviewed' ? '复核通过' : '审核通过'}</Button>}
                {final && day.quantity > 0 && <Button disabled={busy} onClick={() => setQuality(true)}>核对质检</Button>}
                {!review && !final && <Button variant="outline-secondary" onClick={close}>关闭</Button>}
            </Modal.Footer>
        </>}
    </Modal>;
}
