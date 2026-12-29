import { useEffect, useId, useState } from 'react';
import { Alert, Button, Form, Modal, Spinner } from 'react-bootstrap';
import { MdAdd, MdContentCopy, MdDeleteOutline, MdSearch } from 'react-icons/md';
import { failure, hours, machining, machineMinutes, periodMinutes, productSource, statuses } from './api';
import { chinaDay } from '../utils/businessDate';
import type { Daily, Job, Machine, Period, Save } from './api';

const blank: Machine = {
    machine: '', orderId: '', orderNumber: '', itemId: '', designNumber: '', version: '', name: '',
    batchSize: 0, pieces: 0, perCycle: 1, process: 0, clamp: 0, tool: 0, wait: 0, confirmedBy: ''
};

function JobSearch({ order, choose, cancel }: { order: string; choose: (job: Job) => void; cancel: () => void }) {
    const [q, setQuery] = useState(order);
    const [standalone, setStandalone] = useState(false);
    const [list, setList] = useState<Job[]>();
    const [error, setError] = useState('');
    useEffect(() => {
        let active = true;
        setList(undefined);
        setError('');
        const timer = setTimeout(() => {
            machining.jobs(q.trim(), standalone).then(({ data }) => {
                if (active) setList(data);
            }).catch(e => { if (active) setError(failure(e)); });
        }, 220);
        return () => { active = false; clearTimeout(timer); };
    }, [q, standalone]);

    return <>
        <Modal.Header closeButton><Modal.Title>选择加工产品</Modal.Title></Modal.Header>
        <Modal.Body>
            <div className="d-flex gap-2 mb-3 flex-wrap">
                <div className="btn-group">
                    {['订单明细', '无订单产品'].map((s, i) => <Button key={s} variant={standalone === !!i ? 'primary' : 'outline-secondary'}
                        onClick={() => { setStandalone(!!i); setQuery(i ? '' : order); }}>{s}</Button>)}
                </div>
                <Form.Control className="mc-search" value={q} autoFocus maxLength={60}
                    aria-label="搜索加工产品" placeholder={standalone ? '图号、名称或版本' : '订单号、图号、名称或版本'}
                    onChange={e => setQuery(e.target.value)} />
            </div>
            {error ? <Alert variant="danger">{error}</Alert> : !list ? <Spinner size="sm" /> :
                !list.length ? <p className="text-secondary p-3">未找到相符的产品，请更换关键词或切换产品来源。</p> :
                    list.map((job, i) => <button key={i} className="mc-job" onClick={() => choose(job)}>
                        <span><b>{job.designNumber}</b> {job.version} {job.name}
                            {!!job.machines?.length && <small>工艺机台 {job.machines.join('、')}</small>}
                        </span>
                        <span className="text-secondary">{productSource(job)} {job.orderQuantity ? ' / ' + job.orderQuantity + ' 件' : ''}</span>
                    </button>)}
        </Modal.Body>
        <Modal.Footer><Button variant="outline-secondary" onClick={cancel}>返回报工</Button></Modal.Footer>
    </>;
}

interface RowProps {
    row: Machine;
    index: number;
    update: (change: Partial<Machine>) => void;
    pick: () => void;
    duplicate: () => void;
    remove?: () => void;
}
function MachineRow({ row, index, update, pick, duplicate, remove }: RowProps) {
    const suggestions = useId();
    const sample = row.batchSize > 0 && row.batchSize <= 100;
    function num(field: 'batchSize' | 'pieces' | 'perCycle' | 'process' | 'clamp' | 'tool' | 'wait',
        title: string, min: number, whole = false) {
        return <label>{title}
            <input type="number" className="form-control form-control-sm" required min={min}
                inputMode={whole ? 'numeric' : 'decimal'} onFocus={e => e.target.select()}
                max={field === 'batchSize' ? 100000000 : field === 'pieces' ? 10000000 : whole ? 10000 : 1440}
                step={whole ? 1 : 'any'} value={Number.isNaN(row[field]) || (min && !row[field]) ? '' : row[field]}
                onChange={e => {
                    const value = e.target.valueAsNumber;
                    const change = { [field]: value };
                    update(field === 'batchSize' && value > 100 ? { ...change, wait: 0, confirmedBy: '' } : change);
                }} />
        </label>;
    }
    return <div className="mc-line">
        <div className="mc-machine">
            <label>机台 {index + 1}
                <input aria-label="机台号" placeholder="机床号" list={row.machines?.length ? suggestions : undefined} className="form-control form-control-sm"
                    required maxLength={40} value={row.machine} onChange={e => update({ machine: e.target.value })} />
            </label>
            {!!row.machines?.length && <datalist id={suggestions}>{row.machines.map(m => <option value={m} key={m} />)}</datalist>}
            <button className="mc-product" type="button" onClick={pick}>
                <MdSearch size={18} /> {row.itemId ? <span><strong>{row.designNumber} {row.version}</strong> {row.name}
                    <small>{productSource(row)}{row.orderQuantity ? ' · 订单 ' + row.orderQuantity + ' 件' : ''}</small></span> : '选择订单或产品'}
            </button>
            <div className="mc-tags">
                {row.batchSize > 0 && <span className="mc-pill">{sample ? '打样' : '批产'}</span>}
                <b>{(machineMinutes(row) || 0).toFixed(1)} 分</b>
                <Button variant="light" size="sm" onClick={duplicate} title="复制参数并新增机台"><MdContentCopy /> 复制</Button>
                {remove && <Button variant="light" size="sm" aria-label="移除机台" onClick={remove}><MdDeleteOutline size={18} /></Button>}
            </div>
        </div>
        <div className="mc-inputs">
            {num('batchSize', '批次总套数', 1, true)}
            {num('pieces', '本段加工件数', 0, true)}
            {num('perCycle', '每次装夹件数', 1, true)}
            {num('process', '加工 分/次', row.pieces ? 0.001 : 0)}
            {num('clamp', '装夹 分/次', 0)}
            {num('tool', '换刀总分钟', 0)}
            {sample && num('wait', '等机总分钟', 0)}
            {sample && row.wait > 0 && <label>编程确认人
                <input className="form-control form-control-sm" value={row.confirmedBy} required maxLength={60}
                    onChange={e => update({ confirmedBy: e.target.value })} />
            </label>}
        </div>
    </div>;
}

interface Props {
    month: string; existing?: Daily; days: Daily[]; close: () => void; save: Save;
    order: string; showDay: (day: Daily) => void;
}
const duration = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const machineKey = (name: string) => name.trim().normalize('NFKC').toUpperCase();
function validatePeriod(period: Period, prev?: Period) {
    if (period.start && period.end && period.start >= period.end) return '结束时间应晚于开始时间，跨日请分两天填写。';
    if (prev?.end && period.start && prev.end > period.start) return '开始时间早于上一段结束时间，请检查是否重叠。';
    const seen = new Set<string>();
    for (const row of period.rows) {
        const key = machineKey(row.machine);
        if (key && seen.has(key)) return '机台 ' + key + ' 重复，换产品请另加时段。';
        if (key) seen.add(key);
        if (period.start && period.end && row.tool + row.wait > duration(period.end) - duration(period.start)) {
            return (key || '当前机台') + '的换刀和等机时间超过本时段。';
        }
    }
    return '';
}

export default function Editor({ month, existing, days, order, showDay, close, save }: Props) {
    const today = chinaDay();
    const [date, setDate] = useState(existing?.date || (today.startsWith(month) ? today : month + '-01'));
    const [note, setNote] = useState(existing?.note || '');
    const [original] = useState<Period[]>(existing?.periods ||
        [{ start: '', end: '', rows: [{ ...blank }] }]);
    const [periods, setPeriods] = useState(original);
    const [target, setTarget] = useState<{ p: number; r: number } | undefined>(
        order && !existing ? { p: 0, r: 0 } : undefined);
    const [batch, setBatch] = useState<{ period: number; text: string }>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const total = periods.reduce((sum, p) => sum + (periodMinutes(p) || 0), 0);
    const duplicateDate = existing ? undefined : days.find(day => day.date === date);
    const totalPieces = periods.reduce((n, p) => n + p.rows.reduce((sum, r) => sum + (r.pieces || 0), 0), 0);
    const warnings = periods.map((period, i) => validatePeriod(period, periods[i - 1]));
    const firstIssue = warnings.findIndex(Boolean);
    const dirty = periods !== original || note !== (existing?.note || '') || !!batch?.text.trim();
    const mayDiscard = () => !dirty || window.confirm('离开后本次未保存的内容会丢失，确认离开？');
    const lastDay = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10);
    const available = Array.from({ length: +lastDay.slice(-2) }, (_, i) =>
        month + '-' + String(i + 1).padStart(2, '0')).reverse().find(d => d <= today && !days.some(day => day.date === d));

    useEffect(() => {
        if (!dirty || busy) return;
        const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
        window.addEventListener('beforeunload', guard);
        return () => window.removeEventListener('beforeunload', guard);
    }, [dirty, busy]);

    function copyMachines(index: number) {
        const rows = periods[index].rows;
        const names = batch?.text.split(/[,，、;；\s]+/).filter(Boolean).map(machineKey) || [];
        const keys = [...rows.map(row => machineKey(row.machine)), ...names];
        if (!names.length || names.some(name => name.length > 40) || keys.length > 100 || new Set(keys).size !== keys.length) {
            setError('请检查机台号，每个不超过 40 字，同一时段不可重复，合计最多 100 台。');
            return;
        }
        edit(index, { rows: [...rows, ...names.map(machine => ({ ...rows[0], machine, tool: 0, wait: 0, confirmedBy: '' }))] });
        setBatch(undefined);
    }
    function edit(p: number, patch: Partial<Period>) {
        setError('');
        setPeriods(current => current.map((period, i) => i === p ? { ...period, ...patch } : period));
    }
    function update(p: number, r: number, changes: Partial<Machine>) {
        edit(p, { rows: periods[p].rows.map((row, i) => i === r ? { ...row, ...changes } : row) });
    }
    function append() {
        const last = periods[periods.length - 1];
        setBatch(undefined);
        setPeriods([...periods, { start: last.end === '24:00' ? '' : last.end, end: '',
            rows: last.rows.map(r => ({ ...r, pieces: 0, tool: 0, wait: 0, confirmedBy: '' })) }]);
    }
    async function submit(action: 'draft' | 'submit') {
        setBusy(true);
        setError('');
        try {
            if (firstIssue >= 0 || duplicateDate) return;
            if (batch?.text.trim()) {
                setError('请先确认批量添加的机台，或取消批量添加。');
                return;
            }
            if (periods.some(p => p.rows.some(row => !row.itemId))) {
                setError('请为每台 CNC 选择订单或产品。');
                return;
            }
            await save(() => machining.save(date, action, existing?.revision || 0, periods, note),
                action === 'submit' ? '已提交审核' : '草稿已保存');
        } catch (e) { setError(failure(e)); } finally { setBusy(false); }
    }
    return <Modal show onHide={() => { if (busy) return; if (target) setTarget(undefined); else if (mayDiscard()) close(); }} size="xl" fullscreen="lg-down"
        backdrop="static" scrollable className="mc-dialog">
        {target ? <JobSearch order={order} cancel={() => setTarget(undefined)} choose={job => {
            const old = periods[target.p].rows[target.r];
            update(target.p, target.r, {
                ...job, machines: job.machines, itemType: job.itemType, orderQuantity: job.orderQuantity,
                machine: old.machine || (job.machines?.length === 1 ? job.machines[0] : '')
            });
            setTarget(undefined);
        }} /> : <>
            <Modal.Header closeButton={!busy}>
                <Modal.Title>{existing ? '编辑报工' : '新增报工'}</Modal.Title>
            </Modal.Header>
            <Modal.Body className="mc-form">
                <Form id="mc-daily" onSubmit={e => {
                    e.preventDefault();
                    const button = (e.nativeEvent as SubmitEvent).submitter;
                    void submit(button?.id === 'mc-submit' ? 'submit' : 'draft');
                }}>
                    <div className="mc-intro">
                        <label>生产日期
                            <input type="date" aria-label="生产日期" className="form-control form-control-sm mt-1"
                                required value={date} disabled={!!existing} min={month + '-01'}
                                max={lastDay}
                                onChange={e => setDate(e.target.value)} />
                        </label>
                        <div className="mc-help">按每台机床的实测用时填报，换机或换产品时另加时段。<br />
                            100 套及以下为打样，超过 100 套为批产。订单件数仅供参考。</div>
                    </div>
                    {existing?.status === 'returned' && <Alert variant="warning" className="mt-3">
                        退回原因&emsp;{existing.history[existing.history.length - 1]?.comment}</Alert>}
                    {duplicateDate && <Alert className="mc-duplicate" variant="warning">
                        <span>已有当日报工，状态为{statuses[duplicateDate.status]}。</span>
                        <Button size="sm" variant="outline-secondary" onClick={() => { if (mayDiscard()) showDay(duplicateDate); }}>
                            {['draft', 'returned'].includes(duplicateDate.status) ? '继续编辑' : '查看已有日报'}</Button>
                        {available && <Button size="sm" variant="light" onClick={() => setDate(available)}>改填 {available}</Button>}
                    </Alert>}
                    {periods.map((p, i) => <section className="mc-block" key={i}>
                        <div className="mc-bar">
                            <strong>时段 {i + 1}</strong>
                            <input className="form-control form-control-sm" type="time" required aria-label="开始时间"
                                value={p.start} onChange={e => edit(i, { start: e.target.value })} />
                            至
                            <input className="form-control form-control-sm" type="time" required aria-label="结束时间"
                                value={p.end === '24:00' ? '00:00' : p.end}
                                onChange={e => edit(i, { end: e.target.value === '00:00' ? '24:00' : e.target.value })} />
                            {p.end === '24:00' && <small>次日零点</small>}
                            <span className="ms-auto">{p.rows.length} 台 折算 <b>{hours(periodMinutes(p) || 0)}</b> 小时</span>
                            {periods.length > 1 && <Button variant="link" className="text-danger p-0" size="sm"
                                onClick={() => {
                                    if (p.rows.some(row => row.itemId || row.machine) && !window.confirm('确定移除整个时段及其所有机台？')) return;
                                    setBatch(undefined);
                                    setPeriods(periods.filter((_, n) => n !== i));
                                }}>移除时段</Button>}
                        </div>
                        {warnings[i] && <div className="mc-issue" role="alert">{warnings[i]}</div>}
                        {p.rows.map((row, j) => <MachineRow key={j} row={row} index={j}
                            update={v => update(i, j, v)} pick={() => setTarget({ p: i, r: j })}
                            duplicate={() => edit(i, { rows: [...p.rows, { ...row, machine: '', tool: 0, wait: 0, confirmedBy: '' }] })}
                            remove={p.rows.length > 1 ? () => edit(i, { rows: p.rows.filter((_, n) => n !== j) }) : undefined} />)}
                        <div className="mc-line-tools">
                            <Button variant="link" size="sm" disabled={p.rows.length >= 100}
                                onClick={() => edit(i, { rows: [...p.rows, { ...blank }] })}><MdAdd /> 添加机台</Button>
                            {p.rows[0].itemId && p.rows.length < 100 && batch?.period !== i &&
                                <Button variant="link" size="sm" onClick={() => { setError(''); setBatch({ period: i, text: '' }); }}>
                                    <MdContentCopy /> 批量复制首台</Button>}
                        </div>
                        {batch?.period === i && <div className="mc-batch">
                            <label>新增机台号，用空格或逗号分隔。复制首台的件数和加工参数，换刀与等机清零。
                                <input autoFocus className="form-control" placeholder="CNC-02，CNC-03，CNC-04"
                                    value={batch.text} maxLength={4200} onKeyDown={e => { if (e.key === 'Enter') {
                                        e.preventDefault(); copyMachines(i);
                                    } }} onChange={e => { setBatch({ period: i, text: e.target.value }); setError(''); }} />
                            </label>
                            <Button size="sm" variant="light" onClick={() => { setBatch(undefined); setError(''); }}>取消</Button>
                            <Button size="sm" disabled={!batch.text.trim()} onClick={() => copyMachines(i)}>确认添加</Button>
                        </div>}
                    </section>)}
                    <Button variant="outline-primary" size="sm" className="my-3" disabled={periods.length >= 96 || !!batch} onClick={append}><MdAdd /> 添加时段，沿用机台</Button>
                    <Form.Control as="textarea" rows={2} aria-label="备注" placeholder="备注（选填）" maxLength={500} value={note}
                        onChange={e => setNote(e.target.value)} />
                </Form>
            </Modal.Body>
            <Modal.Footer>
                {error && <Alert className="w-100 mb-1 py-2" variant="danger">{error}</Alert>}
                {firstIssue >= 0 && <div className="w-100 mc-warn">请检查时段 {firstIssue + 1} 的提示</div>}
                <span className="me-auto mc-total">共 <b>{totalPieces}</b> 件&emsp;预计有效工时 <b className="text-primary">{hours(total)}</b> 小时</span>
                <Button type="submit" form="mc-daily" variant="outline-secondary" disabled={busy || !!duplicateDate || firstIssue >= 0}>存草稿</Button>
                <Button type="submit" form="mc-daily" id="mc-submit" disabled={busy || !!duplicateDate || firstIssue >= 0}>提交审核</Button>
            </Modal.Footer>
        </>}
    </Modal>;
}
