import { getRoleDisplay } from '../utils/translations';
import { useSearchParams } from 'react-router-dom';
import { FiAlertCircle, FiCheckSquare, FiClock, FiFilter, FiPackage, FiPercent, FiShield, FiUserCheck, FiInbox } from 'react-icons/fi';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Spinner, Table } from 'react-bootstrap';
import { MdAdd, MdChevronLeft, MdChevronRight, MdRefresh, MdSearch } from 'react-icons/md';
import { below, failure, hours, machining, mayReview, nameOf, percent, statuses } from './api';
import { chinaDay } from '../utils/businessDate';
import type { Daily, Employee, Month, Save, Status } from './api';
import Details from './Details';
import Editor from './Editor';
import Settings from './Settings';
import './machining.css';

type Tab = 'own' | 'review' | 'summary' | 'team';
type Dialog = { type: 'editor'; day?: Daily } | { type: 'details'; day: Daily } |
    { type: 'team' | 'attendance'; staff: Employee };
type Filter = 'all' | 'todo' | 'qc' | Status;

const empty = '—';
function shifted(month: string, by: number) {
    const [year, m] = month.split('-').map(Number);
    return new Date(Date.UTC(year, m - 1 + by, 1)).toISOString().slice(0, 7);
}
function quality(day: Daily) {
    if (day.status !== 'approved' || !day.quantity) return empty;
    if (!day.quality) return <span className="mc-warn">待核对</span>;
    const ratio = day.quality.passed / day.quantity * 100;
    return <span className={below(ratio) ? 'mc-warn' : ''}>{percent(ratio)}</span>;
}
function nextPerson(day: Daily, employee: Employee, data: Month) {
    if (day.status === 'returned') return day.history[day.history.length - 1]?.comment;
    if (day.status !== 'submitted' && day.status !== 'reviewed') return empty;
    const id = day.status === 'reviewed' ? employee.accountantId || employee.leaderId : employee.leaderId;
    return data.approvers.find(p => p.id === id)?.name || '待分配';
}

function Board({ data, open }: { data: Month; open: (d: Dialog) => void }) {
    const { actor, employees, reports, approvers } = data;
    const [params, setParams] = useSearchParams();
    const staff = new Map(employees.map(e => [e.id, e]));
    const person = (day: Daily) => staff.get(day.employeeId)!;
    const me = staff.get(actor.id);
    const canReview = actor.admin || employees.some(e => [e.leaderId, e.accountantId].includes(actor.id));
    const myDays = reports.filter(r => r.employeeId === actor.id);
    const requested = params.get('tab');
    const initial = params.get('filter');
    const tab: Tab = requested === 'team' && actor.admin ? 'team' :
        requested === 'summary' ? 'summary' :
        (requested === 'review' || initial === 'todo') && (canReview || actor.hr) ? 'review' :
        actor.operator ? 'own' : canReview ? 'review' : 'summary';
    const filter: Filter = initial && ['all', 'todo', 'qc', ...Object.keys(statuses)].includes(initial) ?
        initial as Filter : 'all';
    const setFilter = (value: Filter) => {
        const next = new URLSearchParams(params);
        next.set('tab', tab);
        if (value === 'all') next.delete('filter');
        else next.set('filter', value);
        setParams(next, { replace: true });
    };
    const [query, setQuery] = useState('');
    const [employee, setEmployee] = useState('');
    const search = query.trim().toLowerCase();
    const own = tab === 'own';
    const team = tab === 'team';
    const summary = tab === 'summary';
    const isDaily = own || tab === 'review';
    const active = own ? myDays : reports;
    const focus = employee ? active.filter(day => day.employeeId === employee) : active;
    const returned = myDays.filter(day => day.status === 'returned').length;
    const pending = myDays.filter(day => ['submitted', 'reviewed'].includes(day.status)).length;
    const drafts = myDays.filter(day => day.status === 'draft').length;
    const approved = focus.filter(r => r.status === 'approved');
    const needsQC = (r: Daily) => r.status === 'approved' && !!r.quantity && !r.quality;
    const mine = (r: Daily) => mayReview(r, person(r), actor.id);
    const todoCount = reports.filter(mine).length;
    const qcCount = approved.filter(needsQC).length;
    const time = approved.reduce((sum, day) => sum + day.minutes, 0);
    const qty = approved.reduce((sum, day) => sum + day.quantity, 0);
    const allStaff = employees.filter(e => (!team || e.role !== 'FORMER') && nameOf(e).toLowerCase().includes(search));
    const days = focus.filter(day => {
        if (filter === 'qc' ? !needsQC(day) : filter === 'todo' ? !mine(day) : filter !== 'all' && day.status !== filter) return false;
        return !search || [day.date, nameOf(person(day)), ...day.periods.flatMap(p =>
            p.rows.flatMap(row => [row.machine, row.designNumber, row.version, row.orderNumber, row.name]))]
            .some(s => s?.toLowerCase().includes(search));
    });
    const who = (id: string) => {
        const user = approvers.find(p => p.id === id);
        return user && <>{user.name}<small>{getRoleDisplay(user.role)}</small></>;
    };
    const switchTab = (next: Tab, id = '') => {
        setParams({ month: data.month, tab: next }, { replace: true });
        setEmployee(id);
        setQuery('');
    };
    const clear = () => {
        setEmployee('');
        setQuery('');
        setFilter('all');
    };
    const tabs: [Tab, string][] = [];
    if (actor.operator) tabs.push(['own', '我的报工']);
    if (canReview || actor.hr) tabs.push(['review', canReview ? '报工审核' : '报工明细']);
    tabs.push(['summary', '月度考核']);
    if (actor.admin) tabs.push(['team', '审核分工']);
    return <>
        <div className="mc-nav">
            {tabs.map(([key, label]) => <button aria-pressed={tab === key} className={tab === key ? 'is-active' : ''} key={key}
                onClick={() => switchTab(key)}>{label}
                {key === 'review' && !!todoCount && <span>{todoCount}</span>}
            </button>)}
        </div>
        {team ? <p className="mc-guide">从现有人员中指定审核人和复核人。分工只适用于机加工考核，员工原有职务不变。</p> :
            <div className="mc-metrics erp-stats">
                <div><i><FiCheckSquare /></i><span>已通过日报<strong>{approved.length}<small>份</small></strong></span></div>
                <div><i><FiClock /></i><span>累计有效工时<strong>{hours(time)}<small>小时</small></strong></span></div>
                <div><i><FiPackage /></i><span>累计加工总数<strong>{qty.toLocaleString()}<small>件</small></strong></span></div>
                <div><i>{own ? <FiPercent /> : <FiShield />}</i>
                    <span>{own ? '月度绩效比例' : '质检待核对'}<strong>
                        {own ? percent(me?.summary.performanceRate ?? null) : qcCount}
                        {own ? !me?.attendance ? <small>出勤待核实</small> : !me.attendance.hours ? <small>出勤为零</small> : null : <small>份</small>}
                    </strong></span>
                </div>
            </div>}
        <div className="mc-panel">
        {isDaily && <div className="mc-section">
            <div><h3>{own ? '报工记录' : canReview ? '审核列表' : '报工明细'}</h3>
                {own && me && <div className="mc-help">
                    <FiUserCheck /> 审核人 {approvers.find(p => p.id === me.leaderId)?.name || '待管理员分配'}
                    {me.accountantId && <span>复核人 {approvers.find(p => p.id === me.accountantId)?.name || '待分配'}</span>}
                </div>}
            </div>
            {own && <Button onClick={() => open({ type: 'editor' })}><MdAdd size={20} /> 新增报工</Button>}
            {!own && canReview && <button className="mc-filter" aria-pressed={filter === 'todo'}
                onClick={() => { setQuery(''); setEmployee(''); setFilter(filter === 'todo' ? 'all' : 'todo'); }}>
                <FiFilter /> 待我处理 <b>{todoCount}</b>
            </button>}
        </div>}
        {own && !!returned && <button className="mc-return" onClick={() => { setQuery(''); setFilter('returned'); }}>
            <FiAlertCircle /> 有 {returned} 份报工已退回，查看原因并修改
        </button>}
        <div className="mc-toolbar">
            <div className="mc-lookup">
                <MdSearch size={19} />
                <input value={query} type="search" aria-label={isDaily ? '搜索报工' : '搜索员工'} placeholder={isDaily ? '日期、员工、订单、机台或图号' : '查找姓名或账号'}
                    onChange={e => setQuery(e.target.value)} />
            </div>
            {employee && <Button size="sm" variant="outline-secondary" onClick={() => setEmployee('')}>
                {staff.get(employee)?.name} ×</Button>}
            {isDaily && <select className="form-select form-select-sm" aria-label="筛选报工状态"
                value={filter} onChange={e => setFilter(e.target.value as Filter)}>
                <option value="all">全部状态</option>
                {!own && canReview && <option value="todo">待我处理（{todoCount}）</option>}
                {Object.entries(statuses).filter(([key]) => key !== 'draft' || own).map(([key, text]) =>
                    <option value={key} key={key}>{text}</option>)}
                <option value="qc">质检待核对</option>
            </select>}
            {(query || employee || filter !== 'all') &&
                <Button variant="link" className="p-0" size="sm" onClick={clear}>清除筛选</Button>}
            <span className="ms-auto mc-help">共 {isDaily ? days.length : allStaff.length} 条</span>
        </div>
        <div className="mc-list">
            <Table responsive hover className="align-middle mb-0">
                {isDaily ? <>
                    <thead><tr><th>生产日期</th>{!own && <th>员工</th>}<th>时段 / 机台</th><th>加工总数</th>
                        <th>有效工时</th><th>合格率</th><th>状态</th><th>处理人 / 退回原因</th><th>操作</th></tr></thead>
                    <tbody>{days.map(day => {
                        const editing = own && (day.status === 'draft' || day.status === 'returned');
                        const jobs = [...new Set(day.periods.flatMap(p => p.rows.map(r => r.orderNumber || r.designNumber)))];
                        return <tr key={day._id}>
                            <td data-label="生产日期"><b>{day.date}</b><small className="mc-source" title={jobs.join('、')}>
                                {jobs[0]}{jobs.length > 1 && ' 等 ' + jobs.length + ' 项'}</small></td>{!own && <td data-label="员工">{person(day).name}<small>{person(day).username}</small></td>}
                            <td data-label="时段 / 机台">{day.periods.length} 段 <small>{day.periods.map(p => p.rows.length).join(' / ')} 台</small></td>
                            <td data-label="加工总数">{day.quantity} 件</td><td data-label="有效工时">{hours(day.minutes)} 小时</td><td data-label="合格率">{quality(day)}</td>
                            <td data-label="状态"><span className={'mc-pill ' + day.status}>{statuses[day.status]}</span></td>
                            <td data-label="处理人 / 退回原因" className="mc-note">{nextPerson(day, person(day), data)}</td>
                            <td data-label="操作">
                                {editing && <Button size="sm" variant="outline-primary" className="me-2"
                                    onClick={() => open({ type: 'editor', day })}>编辑</Button>}
                                <Button size="sm" variant={mine(day) ? 'primary' : 'link'} onClick={() => open({ type: 'details', day })}>
                                    {mine(day) ? '处理' : needsQC(day) && person(day).leaderId === actor.id ? '查看并核对' : '明细'}
                                </Button>
                            </td>
                        </tr>;
                    })}</tbody>
                </> : team ? <>
                    <thead><tr><th>机加工员工</th><th>账号</th><th>审核人</th><th>复核人</th><th>操作</th></tr></thead>
                    <tbody>{allStaff.map(e => <tr key={e.id}><td data-label="机加工员工">{e.name}</td><td data-label="账号">{e.username}</td>
                        <td data-label="审核人">{who(e.leaderId) || <span className="mc-warn">待分配</span>}</td>
                        <td data-label="复核人">{who(e.accountantId) || (e.accountantId ? '待分配' : '未启用')}</td>
                        <td data-label="操作"><Button variant="outline-primary" size="sm" onClick={() => open({ type: 'team', staff: e })}>设置分工</Button></td>
                    </tr>)}</tbody>
                </> : <>
                    <thead><tr><th>员工</th><th>日报</th><th>加工总数</th><th>已核对合格 / 已检</th><th>合格率</th>
                        <th>有效工时</th><th>实际出勤</th><th>绩效比例</th><th>操作</th></tr></thead>
                    <tbody>{allStaff.map(e => {
                        const s = e.summary;
                        return <tr key={e.id}>
                            <td data-label="员工"><b>{e.name}</b><small>{e.role === 'FORMER' ? '历史记录' : e.username}</small></td>
                            <td data-label="日报">{s.approved} 份通过{!!s.pending && <small>{s.pending} 份待处理</small>}</td>
                            <td data-label="加工总数">{s.pieces} 件</td><td data-label="合格 / 已检">{s.passed} / {s.inspected} 件</td>
                            <td data-label="合格率" className={below(s.qualityRate) ? 'mc-warn' : ''}>
                                {s.pieces && s.qualityRate == null ? '待核对' : percent(s.qualityRate)}
                                {below(s.qualityRate) && <small>低于 98%</small>}
                            </td>
                            <td data-label="有效工时">{hours(s.minutes)} 小时</td><td data-label="实际出勤">{e.attendance ? e.attendance.hours + ' 小时' : '待核实'}</td>
                            <td data-label="绩效比例"><b>{percent(s.performanceRate)}</b></td><td data-label="操作">
                                {(actor.admin || actor.hr) && e.role !== 'FORMER' && <Button variant="link" size="sm"
                                    onClick={() => open({ type: 'attendance', staff: e })}>登记出勤</Button>}
                                <Button variant="link" size="sm" onClick={() => switchTab(e.id === actor.id ? 'own' : 'review', e.id)}>日报</Button>
                            </td>
                        </tr>;
                    })}</tbody>
                </>}
            </Table>
            {!(isDaily ? days.length : allStaff.length) && <div className="mc-empty">
                <FiInbox />
                <b>{isDaily ? '暂无符合条件的报工单' : '暂无匹配的机加工员工'}</b>
                {filter !== 'all' && <p>可清除筛选查看当月全部记录。</p>}
                {own && !myDays.length && <p>点击“新增报工”，按实际作业时段填写各台 CNC 的产量和用时。</p>}
                {team && !employees.length && <p>请先在“人员”中为员工设置机加工岗位。</p>}
            </div>}
        </div>
        {isDaily && <div className="mc-list-foot">
            {own && <span>{pending} 份审批中 · {drafts} 份草稿</span>}
            <span>仅已通过的日报计入月度累计</span>
        </div>}
        </div>
        {summary && <div className="mc-help mt-3">仅统计已通过的日报。绩效比例 = 累计有效工时 ÷ 实际出勤工时 × 100%，未核实出勤或出勤为零时不计算。<br />
            质检全部核对后按总件数计算合格率。低于 98% 仅提示，本页不核算发放金额。</div>}
    </>;
}

export default function Machining() {
    const current = chinaDay().slice(0, 7);
    const [params, setParams] = useSearchParams();
    const requested = params.get('month') || '';
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requested) ? requested : current;
    const order = params.get('order') || '';
    const setMonth = (value: string) => {
        const next = new URLSearchParams(params);
        next.set('month', value);
        next.delete('filter');
        setParams(next, { replace: true });
    };
    const [data, setData] = useState<Month>();
    const [dialog, open] = useState<Dialog>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const token = useRef(0);
    const close = () => {
        open(undefined);
        if (order) setParams({ month }, { replace: true });
    };
    useEffect(() => {
        if (order && data?.actor.operator && data.month === month) open({ type: 'editor' });
    }, [order, data?.actor.operator, data?.month, month]);
    const refresh = useCallback(async () => {
        const id = ++token.current;
        setBusy(true);
        setError('');
        try {
            const res = await machining.month(month);
            if (id === token.current) setData(res.data);
        } catch (e) {
            if (id === token.current) { setError(failure(e)); setData(undefined); }
        } finally {
            if (id === token.current) setBusy(false);
        }
    }, [month]);
    useEffect(() => { void refresh(); }, [refresh]);
    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => setNotice(''), 3800);
        return () => clearTimeout(timer);
    }, [notice]);
    const save: Save = async (request, success) => {
        await request();
        close();
        setNotice(success);
        await refresh();
    };
    return <div className="mc">
        <header className="mc-header">
            <h2>机加工考核</h2>
            {month !== current && <Button className="mc-current" variant="link" size="sm" onClick={() => setMonth(current)}>本月</Button>}
            <div className="mc-month">
                <button aria-label="上个月" onClick={() => setMonth(shifted(month, -1))}><MdChevronLeft size={21} /></button>
                <label>{month.slice(0, 4)} 年 {Number(month.slice(5))} 月
                    <input type="month" aria-label="考核月份" value={month} onChange={e => {
                        if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)) setMonth(e.target.value);
                    }} />
                </label>
                <button aria-label="下个月" onClick={() => setMonth(shifted(month, 1))}><MdChevronRight size={21} /></button>
            </div>
            <Button variant="light" aria-label="刷新" disabled={busy} onClick={() => void refresh()}>
                {busy ? <Spinner size="sm" /> : <MdRefresh size={20} />}
            </Button>
        </header>
        {error && <Alert className="mt-3" variant="danger">{error} <Button size="sm" variant="link" onClick={refresh}>重新加载</Button></Alert>}
        {busy && data?.month !== month && <div className="erp-loading" role="status">正在加载报工数据…</div>}
        {notice && <div role="status" className="mc-notice">{notice}</div>}
        {data?.month === month && <>
            <Board data={data} open={open} />
            {dialog?.type === 'editor' && <Editor close={close} save={save} month={month} existing={dialog.day}
                order={order} days={data.reports.filter(r => r.employeeId === data.actor.id)}
                showDay={day => { if (order) setParams({ month }, { replace: true });
                    open({ type: ['draft', 'returned'].includes(day.status) ? 'editor' : 'details', day });
                }} key={dialog.day?._id || 'new'} />}
            {dialog?.type === 'details' && <Details close={close} save={save} day={dialog.day} actor={data.actor}
                employee={data.employees.find(e => e.id === dialog.day.employeeId)!} />}
            {dialog && 'staff' in dialog && <Settings close={close} save={save}
                employee={dialog.staff} assignment={dialog.type === 'team'} data={data} />}
        </>}
    </div>;
}
