import { useCallback, useEffect, useRef, useState, FormEvent, ReactNode } from "react";
import * as XLSX from "xlsx";
import { rpc, Info, Party } from "./api";
import { usePoll, Cards, beep, unlockSound } from "./App";

const TEACHERS = ["Student.Kayon", "Mr. Zerihun", "Mr. Andualem"];
const COLORS = ["#0071e3", "#248a3d", "#b25000", "#6e3cbc", "#c9253d", "#00707f"];
const TABS = ["Overview", "Live", "Classes", "Students", "Report"];
const ms = (d: any) => (d ? Date.parse(d) : 0);
const at = (d: any) => d ? new Date(d).toLocaleTimeString("en-GB", { timeZone: "Africa/Addis_Ababa", hour: "2-digit", minute: "2-digit" }) : "--:--";
const dur = (n: number) => { const s = Math.max(0, Math.floor(n / 1000)); return [s / 3600, (s / 60) % 60, s % 60].map(x => String(Math.floor(x)).padStart(2, "0")).join(":"); };
const pct = (a: number, b: number) => Math.round((a / Math.max(1, b)) * 100);

type Row = { label: string; value: number; max?: number; color?: string };
const Panel = ({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) =>
  <details open className={"g box" + (wide ? " wide" : "")}><summary>{title}</summary>{children}</details>;
const Bars = ({ rows }: { rows: Row[] }) => {
  const sum = rows.reduce((a, r) => a + r.value, 0);
  const top = Math.max(1, ...rows.map(r => r.value));
  return <>{rows.map(r => <div className="br" key={r.label} title={`${r.label}: ${r.value}`}>
    <span>{r.label}</span><b>{r.value}{r.max !== undefined ? ` / ${r.max}` : ""} <small>{pct(r.value, r.max ?? sum)}%</small></b>
    <i><em style={{ width: pct(r.value, r.max ?? top) + "%", background: r.color }} /></i></div>)}</>;
};
const Donut = ({ rows }: { rows: Row[] }) => {
  const sum = Math.max(1, rows.reduce((a, r) => a + r.value, 0)); let p = 0;
  const stops = rows.map(r => { const from = p; p += (r.value / sum) * 100; return `${r.color} ${from}% ${p}%`; }).join(",");
  return <div className="donutwrap"><div className="donut" style={{ background: `conic-gradient(${stops}, var(--track) 0)` }} />
    <div>{rows.map(r => <p key={r.label} title={`${r.value} votes`}><i className="dot" style={{ background: r.color }} />{r.label} {pct(r.value, sum)}%</p>)}</div></div>;
};
const Columns = ({ rows }: { rows: [string, number, string?][] }) => {
  const top = Math.max(1, ...rows.map(r => r[1]));
  return <div className="cols">{rows.map(([l, n, c]) => <div key={l} title={`${l}: ${n}`}><b>{n}</b><i><em style={{ height: pct(n, top) + "%", background: c }} /></i><span>{l}</span></div>)}</div>;
};
const Line = ({ values }: { values: number[] }) => {
  const top = Math.max(1, ...values);
  const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 300},${95 - (v / top) * 90}`).join(" ");
  return <svg viewBox="0 0 300 100" className="line" role="img" aria-label="Votes over time"><polyline points={pts} /></svg>;
};
function Count({ n }: { n: number }) {
  const [v, setV] = useState(0); const last = useRef(0);
  useEffect(() => {
    const from = last.current; last.current = n; let f = 0, i = 0;
    const step = () => { i++; setV(Math.round(from + ((n - from) * i) / 20)); if (i < 20) f = requestAnimationFrame(step); };
    step(); return () => cancelAnimationFrame(f);
  }, [n]);
  return <>{v}</>;
}

// Practice run. It lives only in this browser tab and never calls the server.
function TestRun({ parties, done }: { parties: Party[]; done: () => void }) {
  const [votes, setVotes] = useState<Record<string, number>>({});
  const add = (list: Party[]) => setVotes(o => { const v = { ...o }; list.forEach(p => (v[p.id] = (v[p.id] || 0) + 1)); return v; });
  return <div className="lg"><style>{css}</style>
    <p className="g warn">Test mode. Nothing is sent to the server.</p>
    <Cards parties={parties} pick={p => { unlockSound(); beep(); add([p]); }} />
    <div className="row"><button onClick={() => add(Array.from({ length: 20 }, () => parties[Math.floor(Math.random() * parties.length)]))}>Add 20 random votes</button>
      <button className="red" onClick={done}>End test and erase</button></div>
    <Panel title="Test votes"><Bars rows={parties.map((p, i) => ({ label: p.name, value: votes[p.id] || 0, color: COLORS[i % 6] }))} /></Panel>
  </div>;
}

export default function Admin({ token, info }: { token: string; info: Info }) {
  const fetcher = useCallback(() => rpc("admin_data", { t: token }), [token]);
  const { data, error } = usePoll<any>(fetcher, 1000);
  const [tab, setTab] = useState("Overview"); const [big, setBig] = useState(false);
  const [sound, setSound] = useState(true); const [hide, setHide] = useState(true);
  const [donut, setDonut] = useState(false); const [toast, setToast] = useState(""); const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false); const [stopAsk, setStopAsk] = useState(false); const [adding, setAdding] = useState(false);
  const [start, setStart] = useState(""); const [name, setName] = useState(""); const [cid, setCid] = useState("");
  const [q, setQ] = useState(""); const [cls, setCls] = useState(""); const [vote, setVote] = useState(""); const [role, setRole] = useState("");
  const [sort, setSort] = useState<[string, number]>(["class", 1]); const [page, setPage] = useState(0);
  const [classQ, setClassQ] = useState(""); const [classF, setClassF] = useState(""); const [byTurnout, setByTurnout] = useState(false);
  const [ok, setOk] = useState<string[]>([]); const [now, setNow] = useState(Date.now()); const [updated, setUpdated] = useState(Date.now());

  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  useEffect(() => { if (data) setUpdated(Date.now()); }, [data]);
  useEffect(() => { if (!toast) return; const i = setTimeout(() => setToast(""), 3500); return () => clearTimeout(i); }, [toast]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).matches("input,select,textarea") || e.ctrlKey || e.metaKey) return;
      if (TABS[+e.key - 1]) setTab(TABS[+e.key - 1]);
      if (e.key === "f") full();
      if (e.key === "Escape") { setStopAsk(false); setAdding(false); setBig(false); }
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, []);
  const helpCount = data?.classes.filter((c: any) => c.help).length || 0;
  useEffect(() => { if (helpCount && sound) beep(); }, [helpCount]);
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());

  if (!data) return <div className="lg"><style>{css}</style>{error ? <p className="g warn">{error}</p> : [1, 2, 3].map(i => <div key={i} className="g skel" />)}</div>;
  const status: string = info.status; const live = status === "running" || status === "paused";
  if (testing && !live) return <TestRun parties={info.parties} done={() => setTesting(false)} />;

  const { classes, tally, minutes, logs, students: everyone } = data;
  const students = everyone.filter((s: any) => !s.teacher);
  const total = students.length, voted = students.filter((s: any) => s.voted).length, percent = pct(voted, total);
  const teachersVoted = everyone.filter((s: any) => s.teacher && s.voted).length;
  const sum = (a: number, b: number, id?: number) => minutes.filter((m: any) => { const t = ms(m.minute); return t >= a && t < b && (!id || m.party_id === id); }).reduce((n: number, m: any) => n + m.n, 0);
  const slots: [string, number, string?][] = [];
  const begin = Math.floor(ms(info.starts) / 60000) * 60000, end = ms(info.ends);
  if (status !== "ready" && begin) for (let t = begin; t < end; t += 600000) slots.push([at(t), sum(t, t + 600000)]);
  let running = 0; const growth = slots.map(s => (running += s[1]));
  const per: Record<string, number> = {}; minutes.forEach((m: any) => (per[m.minute] = (per[m.minute] || 0) + m.n));
  const peak = Object.entries(per).sort((a, b) => b[1] - a[1])[0];
  const colorOf = (id: number) => COLORS[tally.findIndex((p: any) => p.id === id) % 6];
  const partyRows: Row[] = tally.map((p: any) => ({ label: p.name, value: p.votes, color: colorOf(p.id) }));
  const ranked = [...tally].sort((a: any, b: any) => b.votes - a.votes);
  const tie = ranked.length > 1 && ranked[0].votes === ranked[1].votes;
  const stopped = status === "stopped", ready = stopped && ok.length === TEACHERS.length;
  const showVotes = stopped || !hide;
  const bestClass = [...classes].sort((a: any, b: any) => pct(b.voted, b.total) - pct(a.voted, a.total))[0];

  const act = async (a: string) => {
    setBusy(true); setStopAsk(false);
    try { await rpc("control", { t: token, act: a, start_time: start ? start + ":00+03:00" : null }); setToast("Done: " + a); }
    catch (e: any) { setToast(e.message); }
    setBusy(false);
  };
  const addStudent = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { await rpc("add_student", { t: token, cid: Number(cid), full_name: name }); setToast(name.trim() + " was added"); setName(""); setAdding(false); }
    catch (err: any) { setToast(err.message); }
    setBusy(false);
  };
  const list = everyone.filter((s: any) => s.name.toLowerCase().includes(q.toLowerCase()) && (!cls || s.class === cls)
    && (!vote || (vote === "yes") === s.voted) && (!role || (role === "teacher") === s.teacher))
    .sort((a: any, b: any) => String(a[sort[0]]).localeCompare(String(b[sort[0]]), undefined, { numeric: true }) * sort[1]);
  const pages = Math.max(1, Math.ceil(list.length / 20)), pg = Math.min(page, pages - 1);
  const shown = classes.filter((c: any) => c.label.toLowerCase().includes(classQ.toLowerCase()) && (!classF || (classF === "on") === (c.state === "Active")))
    .sort((a: any, b: any) => (byTurnout ? pct(b.voted, b.total) - pct(a.voted, a.total) : 0));
  const copyAbsent = () => navigator.clipboard.writeText(students.filter((s: any) => !s.voted).map((s: any) => `${s.class}: ${s.name}`).join("\n")).then(() => setToast("Absent names copied"), () => setToast("Could not copy"));
  const excel = () => {
    const wb = XLSX.utils.book_new();
    const add = (n: string, rows: object[]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), n);
    const all = everyone.map((s: any) => ({ Class: s.class, Name: s.name, Role: s.teacher ? "Teacher" : "Student", Status: s.voted ? "Voted" : "Not voted" }));
    add("Attendance", all); add("Absent", all.filter((s: any) => s.Status === "Not voted"));
    add("Results", ranked.map((p: any) => ({ Number: p.id, Party: p.name, Leader: p.leader, Votes: p.votes })));
    add("Log", logs.map((l: any) => ({ Time: l.at, Account: l.who, Action: l.what })));
    XLSX.writeFile(wb, "ozone-election.xlsx");
  };
  const stats: [string, ReactNode][] = [
    ["Students", <Count n={total} />], ["Voted", <Count n={voted} />], ["Not voted", <Count n={total - voted} />],
    ["Turnout", <><Count n={percent} />%</>], ["Teachers voted", `${teachersVoted} / ${everyone.length - total}`],
    ["Busiest minute", peak ? `${at(peak[0])} (${peak[1]})` : "None"], ["Last 10 minutes", sum(now - 600000, now + 60000)],
    ["Active devices", `${classes.filter((c: any) => c.state === "Active").length} / ${classes.length}`]];
  const pick = (v: string, set: (x: string) => void, label: string, opts: [string, string][]) =>
    <select aria-label={label} value={v} onChange={e => { set(e.target.value); setPage(0); }}><option value="">{label}</option>{opts.map(o => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select>;

  return <div className={`lg${big ? " big" : ""}${tab === "Overview" ? " ov" : ""}`}>
    <style>{css}</style>
    <header className="g top">
      <div><h1>Ozone High School election</h1><small>{at(now)} Addis Ababa, updated {Math.floor((now - updated) / 1000)}s ago</small></div>
      <div className="row">
        <span className={"pill " + status}>{live && <i className="pulse" />}{status}</span>
        {status === "ready" && ms(info.starts) > now && <b>Starts in {dur(ms(info.starts) - now)}</b>}
        {status === "running" && <b>Ends in {dur(end - now)}</b>}
        <button onClick={() => setSound(!sound)}>{sound ? "Sound on" : "Sound off"}</button>
        <button onClick={() => { if (!big) setTab("Overview"); if (!big !== !!document.fullscreenElement) full(); setBig(!big); }}>{big ? "Exit projector" : "Projector"}</button>
      </div>
      {live && <i className="track"><em style={{ width: Math.min(100, pct((status === "paused" ? ms((info as any).paused) || now : now) - begin, end - begin)) + "%" }} /></i>}
    </header>
    {error && <p className="g warn">Connection problem: {error}</p>}
    {classes.filter((c: any) => c.help).map((c: any) => <p className="g warn flash" key={c.id}>Class {c.label} needs help. Send a technician.</p>)}
    <div className="shell">
      <nav className="g">{TABS.map(t => <button key={t} className={tab === t ? "sel" : ""} onClick={() => setTab(t)}>{t}</button>)}</nav>
      <main key={tab}>
        <div className="g box row bar">
          {status === "ready" && <><input type="datetime-local" aria-label="Start time" value={start} onChange={e => setStart(e.target.value)} />
            <button disabled={!start || busy} onClick={() => act("schedule")}>Set start time</button><button className="main" disabled={busy} onClick={() => act("start")}>Start</button></>}
          {status === "running" && <button disabled={busy} onClick={() => act("pause")}>Pause</button>}
          {status === "paused" && <button className="main" disabled={busy} onClick={() => act("resume")}>Resume</button>}
          {live && <button className="red" disabled={busy} onClick={() => setStopAsk(true)}>Stop</button>}
          <button disabled={live} title={live ? "Test is off during the election" : ""} onClick={() => { unlockSound(); beep(); setTesting(true); }}>Test</button>
          {!stopped && <><button onClick={() => setAdding(true)}>Add student</button><button onClick={() => setHide(!hide)}>{hide ? "Show results" : "Hide results"}</button></>}
          {busy && <i className="spin" />}
        </div>
        {tab === "Overview" && <div className="over">
          <div className="kpis">{stats.map(([label, v]) => <div className="g" key={label}><small>{label}</small><b>{v}</b></div>)}</div>
          <section className="g"><h3>Party results</h3>{showVotes ? <Bars rows={partyRows} /> : <p>Results are hidden until voting ends.</p>}</section>
          <section className="g"><h3>Classes</h3><table><thead><tr><th>Class</th><th>Voted</th><th>Turnout</th><th>Teacher</th><th>Device</th></tr></thead>
            <tbody>{classes.map((c: any) => <tr key={c.id} className={c.help ? "flash" : ""}><td>{c.label}</td><td>{c.voted}/{c.total}</td><td>{pct(c.voted, c.total)}%</td><td>{c.teacher_voted ? "Voted" : "Not yet"}</td><td><i className={"dot " + c.state.replace(/ /g, "")} />{c.help ? "Needs help" : c.state}</td></tr>)}</tbody></table></section>
          <section className="g time"><h3>Votes every 10 minutes</h3>{slots.length ? <Columns rows={slots} /> : <p>The chart starts when voting starts.</p>}</section>
        </div>}
        {tab === "Live" && <>
          <div className="stats">{stats.map(([label, v]) => <div className="g stat" key={label}><b>{v}</b><small>{label}</small></div>)}</div>
          {stopped && ranked[0]?.votes > 0 && <div className="g box winner">
            <h2>{tie ? `Tie at ${ranked[0].votes} votes` : `${ranked[0].name} wins with ${ranked[0].votes} votes`}</h2></div>}
          <div className="grid">
            {showVotes ? <>
              <Panel title="Votes by party"><button onClick={() => setDonut(!donut)}>{donut ? "Show bars" : "Show donut"}</button>{donut ? <Donut rows={partyRows} /> : <Bars rows={partyRows} />}</Panel>
              <Panel title="Party columns"><Columns rows={tally.map((p: any) => [p.name, p.votes, colorOf(p.id)])} /></Panel>
              <Panel title="Ranking">{tie && ranked[0].votes > 0 && <span className="pill paused">Tie</span>}
                {!tie && ranked[1] && <p>Lead over second place: {ranked[0].votes - ranked[1].votes}</p>}
                <ol>{ranked.map((p: any, i: number) => <li key={p.id}><i className="av" style={{ background: colorOf(p.id) }}>{p.name.slice(0, 2)}</i>{p.name}, {p.leader}<b>{p.votes}</b></li>)}</ol></Panel>
            </> : <div className="g box">Results are hidden so voters cannot see them.</div>}
            {slots.length > 0 && <><Panel title="Votes every 10 minutes" wide><Columns rows={slots} /><Line values={slots.map(s => s[1])} /></Panel>
              <Panel title="Total votes growth" wide><Line values={growth} /></Panel></>}
          </div></>}
        {tab === "Classes" && <>
          <div className="row"><input placeholder="Search class" value={classQ} onChange={e => setClassQ(e.target.value)} />
            {pick(classF, setClassF, "All devices", [["on", "Active"], ["off", "Not active"]])}
            <button onClick={() => setByTurnout(!byTurnout)}>{byTurnout ? "Normal order" : "Sort by turnout"}</button></div>
          <div className="stats">{shown.map((c: any) => <button key={c.id} className={"g stat" + (c.help ? " flash" : "")} onClick={() => { setCls(c.label); setPage(0); setTab("Students"); }}>
            <div className="ring" style={{ background: `conic-gradient(var(--a) ${pct(c.voted, c.total)}%, var(--track) 0)` }}><span>{pct(c.voted, c.total)}%</span></div>
            <b>{c.label}</b><small><i className={"dot " + c.state.replace(/ /g, "")} />{c.state}</small><small>{c.voted}/{c.total}, teacher {c.teacher_voted ? "voted" : "not yet"}</small>
            <i className="track"><em style={{ width: pct(c.voted, c.total) + "%" }} /></i>
            {c.total > 0 && c.voted === c.total && <span className="pill running">100%</span>}{bestClass?.id === c.id && c.voted > 0 && <span className="pill paused">Top class</span>}
          </button>)}</div>
          <Panel title="Students voted by class"><Bars rows={classes.map((c: any) => ({ label: c.label, value: c.voted, max: c.total }))} /></Panel></>}
        {tab === "Students" && <div className="g box">
          <div className="row"><input placeholder="Search name" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} />
            {pick(cls, setCls, "All classes", classes.map((c: any) => [c.label, c.label]))}
            {pick(vote, setVote, "All votes", [["yes", "Voted"], ["no", "Not voted"]])}
            {pick(role, setRole, "Everyone", [["student", "Students"], ["teacher", "Teachers"]])}
            <button onClick={copyAbsent}>Copy absent names</button></div>
          <div className="scroll"><table><thead><tr>{[["name", "Name"], ["class", "Class"], ["teacher", "Role"], ["voted", "Status"]].map(([k, l]) =>
            <th key={k}><button onClick={() => setSort([k, sort[0] === k ? -sort[1] : 1])}>{l} {sort[0] === k ? (sort[1] > 0 ? "▲" : "▼") : ""}</button></th>)}</tr></thead>
            <tbody>{list.slice(pg * 20, pg * 20 + 20).map((s: any, i: number) => <tr key={i}><td>{s.name}</td><td>{s.class}</td><td>{s.teacher ? "Teacher" : "Student"}</td>
              <td><span className={"pill " + (s.voted ? "running" : "ready")}>{s.voted ? "Voted" : "Not voted"}</span></td></tr>)}</tbody></table></div>
          {!list.length && <p>No one matches. Clear the search or filters.</p>}
          <div className="row"><button disabled={!pg} onClick={() => setPage(pg - 1)}>Previous</button>Page {pg + 1} of {pages}<button disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Next</button></div></div>}
        {tab === "Report" && <>
          <div className="g box"><p>{!stopped ? "Step 1: stop the election." : !ready ? "Step 2: all three teachers approve." : "Step 3: save the report."}</p>
            <i className="track"><em style={{ width: pct((stopped ? 1 : 0) + ok.length, 4) + "%" }} /></i>
            <div className="stats">{TEACHERS.map(n => <label key={n} className="g stat"><input type="checkbox" checked={ok.includes(n)} onChange={e => setOk(e.target.checked ? [...ok, n] : ok.filter(x => x !== n))} />{n}</label>)}</div>
            <div className="row"><button className="main" disabled={!ready} onClick={() => window.print()}>Save report as PDF</button><button disabled={!ready} onClick={excel}>Download Excel</button></div></div>
          {ready && <article className="g box report">
            <h2>Ozone High School election report</h2>
            <p>Voting ran from {at(info.starts)} to {at(info.ends)} (Addis Ababa time). Of {total} students, {voted} voted ({percent}%) and {total - voted} did not. {teachersVoted} teachers also voted. Each voter could choose 1 to 5 parties.</p>
            <p>{!ranked[0]?.votes ? "No votes were cast." : tie ? `There is a tie at ${ranked[0].votes} votes between ${ranked.filter((p: any) => p.votes === ranked[0].votes).map((p: any) => p.name).join(" and ")}.` : `${ranked[0].name}, led by ${ranked[0].leader}, won with ${ranked[0].votes} votes.`}{peak && ` The busiest minute was ${at(peak[0])}, with ${peak[1]} votes.`}</p>
            <div className="stats">{stats.slice(0, 4).map(([l, v]) => <div className="stat" key={l}><b>{v}</b><small>{l}</small></div>)}</div>
            <Bars rows={partyRows} />
            {slots.map(([l, n], i) => <p key={l}>From {l}, {n} votes: {tally.map((p: any) => `${p.name} ${sum(begin + i * 600000, begin + (i + 1) * 600000, p.id)}`).join(", ")}.</p>)}
            <div className="signs">{TEACHERS.map(n => <p key={n}>{n}</p>)}</div><small>Made by Ozone students.</small></article>}
        </>}
        {tab !== "Overview" && <Panel title="Activity log"><div className="scroll log">{[...logs].reverse().slice(0, 100).map((l: any) => <p key={l.id}>{at(l.at)} <b>{l.who}</b> {l.what}</p>)}</div></Panel>}
      </main>
    </div>
    <button className="up" aria-label="Back to top" title="Top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>↑</button>
    {toast && <div className="g toast" role="status">{toast}</div>}
    {(stopAsk || adding) && <div className="veil"><div className="g modal" role="dialog" aria-modal="true">
      {stopAsk ? <><h2>Stop the election?</h2><p>This stops every device and cannot be undone.</p>
        <div className="row"><button onClick={() => setStopAsk(false)}>Keep voting</button><button className="red" onClick={() => act("stop")}>Stop election</button></div></>
        : <form onSubmit={addStudent}><h2>Add a missing student</h2><div className="row"><input autoFocus placeholder="Full name" value={name} onChange={e => setName(e.target.value)} />
          {pick(cid, setCid, "Choose class", classes.map((c: any) => [String(c.id), c.label]))}
          <button className="main" disabled={busy || !name.trim() || !cid}>Add student</button><button type="button" onClick={() => setAdding(false)}>Cancel</button></div></form>}
    </div></div>}
  </div>;
}

const css = `
.lg{--a:#0071e3;--track:#e8e8ed;--line:#d2d2d7;background:#fff;color:#000;color-scheme:light;min-height:100vh;padding:16px 24px;font:15px/1.4 -apple-system,BlinkMacSystemFont,"SF Pro Display",Inter,"Segoe UI",sans-serif;font-variant-numeric:tabular-nums}
.lg *{box-sizing:border-box}
.lg .g{background:#fff;border:1px solid var(--line);border-radius:14px}
.lg button,.lg input,.lg select{font:inherit;color:#000;min-height:36px;padding:5px 16px;border-radius:99px;border:1px solid var(--line);background:#fff}
.lg button{cursor:pointer}.lg button:hover:enabled{filter:brightness(.96)}.lg button:disabled{opacity:.4;cursor:default}
.lg :focus-visible{outline:3px solid var(--a);outline-offset:2px}
.lg button.main,.lg button.sel{background:var(--a);border-color:var(--a);color:#fff}.lg button.red{background:#d70015;border-color:#d70015;color:#fff}
.lg h1{font-size:1.5em;margin:0;letter-spacing:-.02em}.lg .top h1,.lg .top small{color:#000}.lg h2{margin:0 0 10px}.lg h3{margin:0 0 8px;font-size:1.1em}
.lg .top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:12px 18px}.lg .top b{color:#000}
.lg .row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.lg nav{display:flex;gap:4px;background:#f5f5f7;padding:4px;border-radius:99px;width:max-content;max-width:100%;overflow-x:auto;margin:12px auto}
.lg nav button{border:0;background:transparent}.lg nav button.sel{background:var(--a)}
.lg main{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.lg .box{padding:16px;min-width:0}.lg summary{cursor:pointer;font-weight:600;margin-bottom:10px;list-style:none}
.lg .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(310px,1fr));gap:12px}.lg .wide{grid-column:1/-1}
.lg .stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
.lg .stat{display:flex;flex-direction:column;align-items:center;gap:4px;padding:14px;border-radius:14px;height:auto}.lg .stat>b{font-size:1.7em}
.lg.ov{font-size:clamp(12px,1.05vw,22px)}.lg.ov button,.lg.ov input{min-height:2.2em}
.lg .over{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:10px}.lg .over section{padding:12px 16px;min-width:0;overflow:auto}
.lg .kpis{grid-column:1/-1;display:grid;grid-template-columns:repeat(8,1fr);gap:8px}.lg .kpis>div{padding:8px 12px}.lg .kpis small{display:block;color:#515154}.lg .kpis b{font-size:1.7em;white-space:nowrap}
.lg .time{grid-column:1/-1}.lg .time .cols{height:16vh;min-height:110px}
.lg .over table{margin:0}.lg .over td,.lg .over th{padding:.25em .4em}.lg .over .br{margin:.5em 0;font-size:1.15em}
.lg .track{display:block;width:100%;height:6px;border-radius:9px;background:var(--track);overflow:hidden}.lg .track em{display:block;height:100%;background:var(--a)}
.lg .br{display:grid;grid-template-columns:1fr auto;margin:10px 0}.lg .br i{grid-column:1/-1;height:.7em;background:var(--track);border-radius:9px;overflow:hidden}
.lg .br em{display:block;height:100%;background:var(--a);transition:width .6s}
.lg .cols{display:flex;gap:10px;height:180px;overflow-x:auto}.lg .cols>div{flex:1;min-width:38px;display:flex;flex-direction:column;align-items:center}
.lg .cols i{flex:1;width:60%;display:flex;align-items:flex-end}.lg .cols em{width:100%;background:var(--a);border-radius:5px 5px 0 0;transition:height .6s}.lg .cols span{font-size:.8em}
.lg .line{width:100%;height:120px}.lg .line polyline{fill:none;stroke:var(--a);stroke-width:2}
.lg .donutwrap{display:flex;gap:20px;align-items:center;flex-wrap:wrap}.lg .donut,.lg .ring{width:150px;height:150px;border-radius:50%;display:grid;place-items:center}
.lg .donut{mask:radial-gradient(transparent 55%,#000 56%)}.lg .ring{width:76px;height:76px}.lg .ring span{width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:#fff;font-size:.85em}
.lg .dot{display:inline-block;width:.6em;height:.6em;border-radius:50%;background:#8e8e93;margin-right:6px}.lg .dot.Active{background:#248a3d}.lg .dot.Offline{background:#b25000}.lg .dot.Loggedout{background:#d70015}
.lg .pill{padding:3px 12px;border-radius:99px;background:var(--track);text-transform:capitalize;white-space:nowrap}.lg .pill.running{background:#dcf4e2}.lg .pill.paused{background:#ffedd5}.lg .pill.stopped{background:#ffe2e5}
.lg .pulse{display:inline-block;width:8px;height:8px;border-radius:50%;background:#d70015;margin-right:6px}
.lg ol{padding:0;list-style:none}.lg li{display:flex;align-items:center;gap:10px;margin:8px 0}.lg li b{margin-left:auto}
.lg .av{width:36px;height:36px;border-radius:50%;display:grid;place-items:center;color:#fff;font-style:normal}
.lg .scroll{overflow:auto}.lg .log{max-height:240px}.lg table{width:100%;border-collapse:collapse;margin:12px 0}.lg td,.lg th{text-align:left;padding:8px;border-bottom:1px solid var(--track)}
.lg .warn{padding:10px 18px;margin:10px 0;border-color:#d70015}.lg .flash{background:#ffe2e5}
.lg .winner{text-align:center}
.lg .skel{height:140px;margin:16px 0;background:#f5f5f7}
.lg .spin{width:20px;height:20px;border-radius:50%;border:3px solid var(--track);border-top-color:var(--a);animation:spin .8s linear infinite}
.lg .up{position:fixed;right:16px;bottom:16px}.lg.ov .up,.lg.big nav,.lg.big .bar{display:none}.lg.big main{margin-top:10px}
.lg .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);padding:12px 22px;z-index:20;box-shadow:0 8px 24px #0002}
.lg .veil{position:fixed;inset:0;background:#0004;display:grid;place-items:center;z-index:10;padding:16px}.lg .modal{padding:24px;max-width:480px}
.lg .signs{display:flex;gap:24px;margin-top:50px}.lg .signs p{flex:1;border-top:1px solid;padding-top:6px}
@keyframes spin{to{transform:rotate(360deg)}}
@media(max-width:900px){.lg{padding:8px}.lg .over,.lg .grid{grid-template-columns:minmax(0,1fr)}.lg .kpis{grid-template-columns:repeat(2,1fr)}}
@media print{body *{visibility:hidden}.lg .report,.lg .report *{visibility:visible}.lg .report{position:absolute;inset:0 0 auto;border:0}.lg em,.lg i{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;