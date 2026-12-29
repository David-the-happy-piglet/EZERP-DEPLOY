// All dates are production dates in China. Durations are minutes, not timestamps.
export class InputError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

export function check(condition, message, status) {
    if (!condition) throw new InputError(message, status);
}

export function stringValue(value, field, max = 100, optional = false) {
    if (optional && value == null) return '';
    check(typeof value === 'string' && (optional || value.trim()) && value.trim().length <= max,
        field + '不能为空或超出长度限制');
    return value.trim();
}

export function numeric(value, field, min, max, integer = false) {
    check(Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isInteger(value)),
        field + '应为 ' + min + ' 至 ' + max + ' 之间的' + (integer ? '整数' : '数值'));
    return value;
}

export function validMonth(month) {
    check(typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month), '月份格式应为 YYYY-MM');
    return month;
}

export function validDay(date) {
    check(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
        && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date,
        '报工日期无效');
    return date;
}

function clock(text, allowMidnight = false) {
    if (allowMidnight && text === '24:00') return 1440;
    check(typeof text === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(text), '请填写有效的时段起止时间');
    return Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
}

export function jobKey({ orderId, itemId, version, designNumber }) {
    return JSON.stringify([orderId || '', itemId, version || '', designNumber || '']);
}

// Each row represents one CNC in a period with a constant set of active machines.
// Only use product metadata resolved by the server, never computed fields sent by the browser.
export function calculatePeriods(periods, jobs) {
    check(Array.isArray(periods) && periods.length && periods.length <= 96, '每天需填写 1 至 96 个时段');
    let lastEnd = 0;
    let quantity = 0;
    let minutes = 0;
    const results = periods.map((period, index) => {
        const label = '时段 ' + (index + 1) + '：';
        const start = clock(period?.start);
        const end = clock(period?.end, true);
        check(start < end && start >= lastEnd, label + '请按时间顺序填写，时段不可重叠或跨日');
        lastEnd = end;
        check(Array.isArray(period.rows) && period.rows.length && period.rows.length <= 100,
            label + '至少填写一台 CNC，最多 100 台');
        const seen = new Set();
        let machineMinutes = 0;
        const rows = period.rows.map(input => {
            const machine = stringValue(input?.machine, label + '机台号', 40).normalize('NFKC').toUpperCase();
            check(!seen.has(machine), label + '机台 ' + machine + ' 重复，换产品请拆分时段');
            seen.add(machine);
            const job = jobs.get(jobKey(input));
            check(job, label + machine + ' 的订单或产品无效，请重新选择');
            const batchSize = numeric(input.batchSize, '批次总套数', 1, 100000000, true);
            const sample = batchSize <= 100;
            const pieces = numeric(input.pieces, '加工总件数', 0, 10000000, true);
            const perCycle = numeric(input.perCycle, '每次装夹件数', 1, 10000, true);
            const process = numeric(input.process, '每次加工分钟数', pieces ? 0.001 : 0, 1440);
            const clamp = numeric(input.clamp, '每次装夹分钟数', 0, 1440);
            const tool = numeric(input.tool, '本时段换刀分钟数', 0, 1440);
            const wait = numeric(input.wait, '本时段等机分钟数', 0, 1440);
            check(sample || wait === 0, label + '批产件不能计入打样等机时间');
            check(wait + tool <= end - start, label + '换刀与等机时长不能超过该时段');
            const confirmedBy = wait ? stringValue(input.confirmedBy, '确认等机时间的编程人员', 60) : '';
            // Changeovers and programmer-confirmed waiting are totals, counted only once.
            const total = pieces * (process + clamp) / perCycle + tool + wait;
            machineMinutes += total;
            quantity += pieces;
            return { ...job, machine, batchSize, sample, pieces, perCycle, process, clamp, tool, wait, confirmedBy, total };
        });
        const effective = machineMinutes / seen.size;
        minutes += effective;
        return { start: period.start, end: period.end, rows, minutes: effective, duration: end - start };
    });
    return { periods: results, quantity, minutes };
}

export function summarize(reports, attendance) {
    let minutes = 0, pieces = 0, inspected = 0, passed = 0, approved = 0;
    for (const report of reports) {
        if (report.status !== 'approved') continue;
        approved++;
        minutes += report.minutes;
        pieces += report.quantity;
        if (report.quality) {
            inspected += report.quality.inspected;
            passed += report.quality.passed;
        }
    }
    const hours = attendance?.hours;
    return {
        approved, pending: reports.filter(r => ['submitted', 'reviewed'].includes(r.status)).length,
        minutes, pieces, inspected, passed,
        // Incomplete inspection must not silently become a 100% pass rate.
        qualityRate: inspected > 0 && inspected === pieces ? (passed / inspected) * 100 : null,
        performanceRate: approved && hours > 0 ? (minutes / (hours * 60)) * 100 : null
    };
}
