/* Household Accounts – reminder logic shared by the app and the daily reminder job.
   Works out what is due (chits, loans, bills, money to receive, reminders, tasks),
   who should be told, and the message text. No personal data is stored in this file. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HHRem = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
  const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return ymd(d).slice(0, 7); };
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
  const dim = (y, m) => new Date(y, m, 0).getDate();
  const dueOn = (ym, day) => { const [y, m] = ym.split('-').map(Number); return ym + '-' + pad(Math.min(Math.max(1, +day || 1), dim(y, m))); };
  const INR = n => '₹' + Math.round(+n || 0).toLocaleString('en-IN');
  const nice = s => parse(s).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

  const DEFAULTS = { on: true, days: [7, 3, 1, 0], late: [1, 3, 7], kanthi: 'kanthirava.b@gmail.com', kanthiName: 'Kanthi', kanthiPhone: '', email: true, whatsapp: true, toPerson: true };
  const settings = S => {
    const s = Object.assign({}, DEFAULTS, (S && S.remset) || {});
    s.days = (Array.isArray(s.days) ? s.days : DEFAULTS.days).map(Number).filter(n => n >= 0);
    s.late = (Array.isArray(s.late) ? s.late : DEFAULTS.late).map(Number).filter(n => n > 0);
    return s;
  };
  const phoneOf = p => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 10) d = '91' + d; if (d.length === 11 && d[0] === '0') d = '91' + d.slice(1); return d; };
  const people = S => {
    const m = {};
    for (const p of [...((S && S.members) || []), ...((S && S.staff) || [])]) {
      if (p && p.name) m[p.name] = { name: p.name, email: String(p.email || '').trim(), phone: phoneOf(p.phone) };
    }
    return m;
  };

  /* Everything due from `today - 31 days` (overdue) up to `today + horizon` days that is not yet done. */
  function computeDue(S, today, horizon) {
    S = S || {};
    const set = settings(S), T = S.txns || [], ids = new Set(T.map(t => t.id)), items = [];
    if (horizon == null) horizon = Math.max(0, ...set.days);
    const end = addDays(today, horizon), start = addDays(today, -31), ym = today.slice(0, 7);
    const months = [addMonths(ym, -1), ym, addMonths(ym, 1), addMonths(ym, 2)];
    const refIn = (ref, m) => T.some(t => t.ref === ref && t.type === 'out' && String(t.date).startsWith(m));
    const add = o => { if (o.off) return; if (o.due > end || o.due < start) return; o.days = daysBetween(today, o.due); items.push(o); };

    for (const x of S.loans || []) {
      const day = +x.dueDay || 0; if (!day) continue;
      const off = x.rem && x.rem.on === false;
      const n = (+x.before || 0) + T.filter(t => t.ref === x.id && t.type === 'out').length;
      for (const m of months) {
        if (m < (x.startYm || ym)) continue;
        const due = dueOn(m, day);
        if (refIn(x.id, m)) continue;
        if (x.kind === 'chit') {
          if (x.months && n >= +x.months) continue;
          const last = T.filter(t => t.ref === x.id && t.type === 'out').sort((a, b) => String(a.date).localeCompare(String(b.date))).pop();
          add({ key: 'chit:' + x.id + ':' + m, kind: 'Chit instalment', title: x.name + (x.org ? ' (' + x.org + ')' : ''), due, amt: 0, amtNote: last ? 'amount changes; last was ' + INR(last.amt) : 'amount changes monthly', who: x.who || '', dir: 'out', recur: true, off });
        } else if (x.ltype === 'emi') {
          if (x.months && n >= +x.months) continue;
          add({ key: 'emi:' + x.id + ':' + m, kind: 'Loan EMI', title: x.name, due, amt: +x.emi || 0, who: x.who || '', dir: 'out', recur: true, off });
        } else {
          add({ key: 'int:' + x.id + ':' + m, kind: 'Loan interest', title: x.name, due, amt: 0, who: x.who || '', dir: 'out', recur: true, off });
        }
      }
    }
    for (const r of S.recur || []) {
      const off = r.rem && r.rem.on === false;
      for (const m of months) {
        if (m < (r.startYm || ym)) continue;
        const mm = +m.slice(5), f = +r.freq || 1;
        if (!(f === 1 || ((mm - (+r.start || 1) + 120) % f === 0))) continue;
        if (r.paid && r.paid[m] && ids.has(r.paid[m])) continue;
        add({ key: 'recur:' + r.id + ':' + m, kind: r.dir === 'in' ? 'Money to receive' : 'Bill to pay', title: r.name, due: dueOn(m, r.day), amt: +r.amt || 0, who: r.who || '', dir: r.dir === 'in' ? 'in' : 'out', recur: f === 1, freq: f, off });
      }
    }
    for (const r of S.reminders || []) {
      if (!r.due) continue;
      add({ key: 'rem:' + r.id + ':' + r.due, kind: r.type || 'Reminder', title: r.name, due: r.due, amt: +r.amt || 0, who: r.who || '', dir: 'out', off: r.rem && r.rem.on === false });
    }
    for (const w of S.work || []) {
      if (!w.due || w.status === 'done') continue;
      add({ key: 'task:' + w.id + ':' + w.due, kind: 'Task', title: w.task, due: w.due, amt: 0, who: w.who || '', dir: '', off: w.rem && w.rem.on === false });
    }
    return items.sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
  }

  const whenText = d => d < 0 ? 'overdue by ' + (-d) + ' day' + (d === -1 ? '' : 's') : d === 0 ? 'due today' : d === 1 ? 'due tomorrow' : 'due in ' + d + ' days';
  const line = it => `${it.kind}: ${it.title}${it.amt ? ' – ' + INR(it.amt) + (it.amtNote ? ' (' + it.amtNote + ')' : '') : it.amtNote ? ' – ' + it.amtNote : ''} – ${nice(it.due)} (${whenText(it.days)})${it.who ? ' – ' + it.who : ''}`;

  /* Which items should go out today, and to whom. */
  function plan(S, today) {
    const set = settings(S), P = people(S);
    if (!set.on) return { set, items: [], recipients: [] };
    const items = computeDue(S, today).filter(it => it.days >= 0 ? set.days.includes(it.days) : set.late.includes(-it.days));
    const rec = {};
    const addTo = (key, info, it) => { (rec[key] = rec[key] || Object.assign({ items: [] }, info)).items.push(it); };
    for (const it of items) {
      const p = it.who && P[it.who];
      if (set.toPerson && p && (p.email || p.phone) && !(set.kanthi && p.email && p.email.toLowerCase() === set.kanthi.toLowerCase())) addTo('p:' + p.name, { name: p.name, email: p.email, phone: p.phone }, it);
      if (set.kanthi || set.kanthiPhone) addTo('kanthi', { name: set.kanthiName || 'Kanthi', email: set.kanthi, phone: phoneOf(set.kanthiPhone), all: true }, it);
    }
    return { set, items, recipients: Object.values(rec) };
  }

  function message(name, items, today) {
    const head = `Hello ${name}, Household Accounts reminder for ${nice(today)}:`;
    return { subject: `Household reminders · ${items.length} due · ${nice(today)}`, text: [head, '', ...items.map(it => '• ' + line(it)), '', 'Open the app: https://lalithanaturals.github.io/myhouse/'].join('\n'), oneLine: items.map(line).join(' | ') };
  }

  return { computeDue, plan, message, line, whenText, settings, people, phoneOf, INR, nice, addDays, DEFAULTS };
});
