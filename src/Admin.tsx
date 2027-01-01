import { useCallback, useState, FormEvent } from "react";
import * as XLSX from "xlsx";
import { rpc, Info, Party } from "./api";
import { usePoll, Cards, beep, unlockSound } from "./App";

const TEACHERS = ["Student.Kayon", "Mr. Zerihun", "Mr. Andualem"];
const COLORS = ["#0071e3", "#1f9d55", "#e8890c", "#8e44ec", "#e0393e", "#5b6b7f"];
const at = (d: string | number) => new Date(d).toLocaleTimeString("en-GB", { timeZone: "Africa/Addis_Ababa", hour: "2-digit", minute: "2-digit" });

type Row = { label: string; value: number; max?: number; color?: string };
const Bars = ({ title, rows }: { title: string; rows: Row[] }) => {
  const top = Math.max(1, ...rows.map(r => r.value));
  return <section className="panel"><h3>{title}</h3>{rows.map(r => <div className="bar" key={r.label}>
    <span>{r.label}</span><b>{r.value}{r.max !== undefined && <small> / {r.max}</small>}</b>
    <i><em style={{ width: (r.value / Math.max(1, r.max ?? top)) * 100 + "%", background: r.color }} /></i>
  </div>)}</section>;
};
const Columns = ({ title, rows }: { title: string; rows: [string, number][] }) => {
  const top = Math.max(1, ...rows.map(r => r[1]));
  return <section className="panel wide"><h3>{title}</h3><div className="columns">{rows.map(([label, n]) =>
    <div key={label} title={`${label}: ${n}`}><b>{n}</b><i><em style={{ height: (n / top) * 100 + "%" }} /></i><span>{label.split("–")[0]}</span></div>)}</div></section>;
};

// Practice run. It lives only in this browser tab and never calls the server.
function TestRun({ parties, done }: { parties: Party[]; done: () => void }) {
  const [votes, setVotes] = useState<Record<string, number>>({});
  const add = (list: Party[]) => setVotes(old => { const v = { ...old }; list.forEach(p => (v[p.id] = (v[p.id] || 0) + 1)); return v; });
  const sample = () => add(Array.from({ length: 20 }, () => parties[Math.floor(Math.random() * parties.length)]));
  const total = Object.values(votes).reduce((a, b) => a + b, 0);
  return (<>
    <p className="testing">Test mode. Nothing is sent to the server.</p>
    <h2>{total} test votes</h2>
    <Cards parties={parties} pick={p => { unlockSound(); beep(); add([p]); }} />
    <div className="controls"><button onClick={sample}>Add 20 random votes</button><button className="danger" onClick={done}>End test and erase</button></div>
    <div className="charts"><Bars title="Test votes by party" rows={parties.map((p, i) => ({ label: p.name, value: votes[p.id] || 0, color: COLORS[i % COLORS.length] }))} /></div>
  </>);
}

function AddStudent({ token, classes }: { token: string; classes: any[] }) {
  const [name, setName] = useState(""); const [cid, setCid] = useState("");
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg("");
    try {
      await rpc("add_student", { t: token, cid: Number(cid), full_name: name });
      setMsg(`${name.trim()} was added to ${classes.find(c => c.id === Number(cid))?.label}`); setName("");
    } catch (err: any) { setMsg(err.message); }
    setBusy(false);
  };
  return (<form className="controls panel" onSubmit={submit}>
    <strong>Add a missing student</strong>
    <input placeholder="Full name" aria-label="Full name" value={name} onChange={e => setName(e.target.value)} />
    <select aria-label="Class" value={cid} onChange={e => setCid(e.target.value)} style={{ minHeight: 48, borderRadius: 12, padding: "0 12px" }}>
      <option value="">Choose class</option>
      {classes.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
    </select>
    <button disabled={busy || !name.trim() || !cid}>Add student</button>
    <span role="status">{msg}</span>
  </form>);
}

export default function Admin({ token, info }: { token: string; info: Info }) {
  const fetcher = useCallback(() => rpc("admin_data", { t: token }), [token]);
  const { data, error } = usePoll<any>(fetcher, 1000);
  const [ok, setOk] = useState<string[]>([]); const [start, setStart] = useState(""); const [msg, setMsg] = useState("");
  const [testing, setTesting] = useState(false);
  if (!data) return <p>{error || "Loading…"}</p>;
  const live = info.status === "running" || info.status === "paused";
  if (testing && !live) return <TestRun parties={info.parties} done={() => setTesting(false)} />;
  const act = (a: string) => { if (a === "stop" && !window.confirm("Stop the election for every device? This cannot be undone.")) return;
    rpc("control", { t: token, act: a, start_time: start ? start + ":00+03:00" : null }).then(() => setMsg("Done"), e => setMsg(e.message)); };
  const { classes, tally, minutes, logs } = data;
  const everyone = data.students;
  const students = everyone.filter((s: any) => !s.teacher);
  const teachersVoted = everyone.filter((s: any) => s.teacher && s.voted).length;
  const total = students.length, voted = students.filter((s: any) => s.voted).length;
  const percent = Math.round((voted / Math.max(1, total)) * 100);
  const sum = (from: number, to: number, id?: number) => minutes.filter((m: any) => { const t = Date.parse(m.minute); return t >= from && t < to && (!id || m.party_id === id); }).reduce((n: number, m: any) => n + m.n, 0);
  const slots: [string, number][] = [];
  const begin = Math.floor(Date.parse(info.starts) / 60000) * 60000, end = Date.parse(info.ends);
  if (info.status !== "ready") for (let t = begin; t < end; t += 600000) slots.push([`${at(t)}–${at(Math.min(t + 600000, end))}`, sum(t, t + 600000)]);
  const ranked = [...tally].sort((a: any, b: any) => b.votes - a.votes);
  const tie = ranked.length > 1 && ranked[0].votes === ranked[1].votes;
  const ready = info.status === "stopped" && ok.length === TEACHERS.length;
  const perMinute: Record<string, number> = {};
  minutes.forEach((m: any) => (perMinute[m.minute] = (perMinute[m.minute] || 0) + m.n));
  const peak = Object.entries(perMinute).sort((a, b) => b[1] - a[1])[0];
  const excel = () => {
    const wb = XLSX.utils.book_new();
    const add = (n: string, rows: object[]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), n);
    const list = everyone.map((s: any) => ({ Class: s.class, Name: s.name, Role: s.teacher ? "Teacher" : "Student", Status: s.voted ? "Voted" : "Not voted" }));
    add("Attendance", list); add("Absent", list.filter((s: any) => s.Status === "Not voted"));
    add("Results", ranked.map((p: any) => ({ Number: p.id, Party: p.name, Leader: p.leader, Votes: p.votes })));
    add("Log", logs.map((l: any) => ({ Time: l.at, Account: l.who, Action: l.what })));
    XLSX.writeFile(wb, "ozone-election.xlsx");
  };
  return (<>
    <div className="mascot" aria-hidden="true">🗳️</div>
    <div className="controls panel">
      <input type="datetime-local" aria-label="Start time" value={start} onChange={e => setStart(e.target.value)} />
      <button disabled={!start} onClick={() => act("schedule")}>Set start time</button>
      {["start", "pause", "resume", "stop"].map(a => <button key={a} className={a === "stop" ? "danger" : ""} onClick={() => act(a)}>{a[0].toUpperCase() + a.slice(1)}</button>)}
      <button disabled={live} onClick={() => { unlockSound(); beep(); setTesting(true); }}>Test</button>
      <span role="status">{msg || error}</span>
    </div>
    {info.status !== "stopped" && <AddStudent token={token} classes={classes} />}
    {classes.filter((c: any) => c.help).map((c: any) => <p className="alert" key={c.id}>Class {c.label} needs help. Send a technician.</p>)}
    <div className="turnout panel">
      <div className="ring" style={{ background: `conic-gradient(var(--accent) ${percent}%, var(--track) 0)` }}><span>{percent}%</span></div>
      <h2>{voted} students voted, {total - voted} not yet, of {total}</h2>
      <p>Teachers voted: {teachersVoted} of {everyone.length - total}</p>
    </div>
    <div className="charts">
      <Bars title="Votes by party" rows={tally.map((p: any, i: number) => ({ label: p.name, value: p.votes, color: COLORS[i % COLORS.length] }))} />
      <Bars title="Students voted by class" rows={classes.map((c: any) => ({ label: c.label, value: c.voted, max: c.total }))} />
      {slots.length > 0 && <Columns title="Votes every 10 minutes" rows={slots} />}
    </div>
    <Cards parties={tally.map((p: any) => ({ ...info.parties.find(x => x.id === p.id)!, leader: `${p.votes} votes` }))} />
    <h3>Devices</h3>
    <div className="devices">{classes.map((c: any) => <div key={c.id} className={c.state === "Active" ? "on" : ""}><b>{c.label}</b> {c.state}<br />{c.voted}/{c.total}<br />Teacher: {c.teacher_voted ? "voted" : "not yet"}</div>)}</div>
    <h3>Final report</h3>
    <p>Stop the election, then all three teachers tick their names.</p>
    {TEACHERS.map(n => <label key={n}><input type="checkbox" checked={ok.includes(n)} onChange={e => setOk(e.target.checked ? [...ok, n] : ok.filter(x => x !== n))} /> {n}</label>)}
    <div className="controls"><button disabled={!ready} onClick={() => window.print()}>Save report as PDF</button><button disabled={!ready} onClick={excel}>Download Excel</button></div>
    {ready && <article className="panel">
      <h2>Ozone High School election report</h2>
      <p>Voting ran from {at(info.starts)} to {at(info.ends)} (Addis Ababa time). Of {total} students, {voted} voted ({percent}%) and {total - voted} did not. {teachersVoted} teachers also voted. Each voter could choose 1 to 5 parties.</p>
      <p>{!ranked[0]?.votes ? "No votes were cast." : tie ? `There is a tie at ${ranked[0].votes} votes between ${ranked.filter((p: any) => p.votes === ranked[0].votes).map((p: any) => p.name).join(" and ")}.` : `${ranked[0].name}, led by ${ranked[0].leader}, won with ${ranked[0].votes} votes${ranked[1] ? `, ahead of ${ranked[1].name} with ${ranked[1].votes}` : ""}.`}
        {peak && ` The busiest minute was ${at(peak[0])}, with ${peak[1]} votes.`}</p>
      {slots.map(([label, n], i) => <p key={label}>From {label}, {n} votes were cast. {tally.map((p: any) => `${p.name}: ${sum(begin + i * 600000, begin + (i + 1) * 600000, p.id)}`).join(", ")}.</p>)}
      <ol>{ranked.map((p: any) => <li key={p.id}>{p.name} ({p.leader}): {p.votes}</li>)}</ol>
      <p>Approved by {TEACHERS.join(", ")}. Made by Ozone students.</p>
    </article>}
  </>);
}