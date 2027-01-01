import { useEffect, useState, useCallback, FormEvent } from "react";
import { rpc, Info, User, Party } from "./api";
import Admin from "./Admin";

const MIN_CHOICES = 1;
const MAX_CHOICES = 5;

export function usePoll<T>(fn: () => Promise<T>, ms: number) {
  const [data, set] = useState<T>(); const [error, setError] = useState("");
  const load = useCallback(() => fn().then(d => { set(d); setError(""); }, e => setError(e.message)), [fn]);
  useEffect(() => { let on = true, id = 0; const loop = async () => { await load(); if (on) id = window.setTimeout(loop, ms); }; loop(); return () => { on = false; clearTimeout(id); }; }, [load, ms]);
  return { data, error, load };
}
const getInfo = async () => { const i = await rpc<Info>("public_info"); return { ...i, offset: Date.parse(i.now) - Date.now() }; };
const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return [s / 86400, (s / 3600) % 24, (s / 60) % 60, s % 60].map(n => String(Math.floor(n)).padStart(2, "0")).join(":").replace(/^00:/, ""); };

// Phones only allow sound after a tap, so unlockSound() must run inside a click.
let audio: AudioContext | undefined;
export function unlockSound() {
  try {
    const nav = navigator as any; if (nav.audioSession) nav.audioSession.type = "playback";
    audio ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    if (audio.state !== "running") audio.resume().catch(() => {});
    const o = audio.createOscillator(), g = audio.createGain(); g.gain.value = 0;
    o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.01);
  } catch { /* no sound on this device */ }
}
export function beep() {
  if (!audio) return;
  try {
    const t = audio.currentTime;
    [[880, 0], [1320, 0.15]].forEach(([freq, delay]) => {
      const o = audio!.createOscillator(), g = audio!.createGain(), at = t + delay;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.6, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.4);
      o.connect(g); g.connect(audio!.destination); o.start(at); o.stop(at + 0.4);
    });
  } catch { /* the vote is already saved, so never fail here */ }
}

export const Cards = ({ parties, pick, chosen = [] }: { parties: Party[]; pick?: (p: Party) => void; chosen?: number[] }) => (
  <div className="parties">{parties.map(p => (
    <button key={p.id} className="party" disabled={!pick} aria-pressed={chosen.includes(p.id)}
      style={chosen.includes(p.id) ? { outline: "4px solid var(--accent)" } : undefined} onClick={() => pick?.(p)}>
      <b>{chosen.includes(p.id) ? "✓" : p.id}</b><img src={p.logo} alt="" /><strong>{p.name}</strong><span>{p.leader}</span>
    </button>))}</div>);

const savedUser = (): User | null => { try { return JSON.parse(sessionStorage.getItem("user") || "null"); } catch { return null; } };

export default function App() {
  const [user, setUser] = useState<User | null>(savedUser);
  const [page, setPage] = useState<"home" | "login">(window.location.pathname === "/login" ? "login" : "home");
  const { data: info, error, load } = usePoll(getInfo, 1500);
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 500); return () => clearInterval(id); }, []);
  const save = (u: User | null) => { u ? sessionStorage.setItem("user", JSON.stringify(u)) : sessionStorage.removeItem("user"); setUser(u); setPage("home"); };
  const logout = () => { if (user) rpc("logout", { t: user.token }).catch(() => {}); save(null); };
  if (!info) return <main><p>{error || "Loading…"}</p></main>;
  const now = info.status === "paused" ? Date.parse(info.paused!) : Date.now() + info.offset;
  const time = info.status === "ready" ? "Starts in " + clock(Date.parse(info.starts) - now)
    : info.status === "stopped" ? "Election closed" : (info.status === "paused" ? "Paused " : "Time left ") + clock(Date.parse(info.ends) - now);
  return (<>
    <header><span>Ozone Election</span><time>{time}</time>{user && <button onClick={logout}>Log out</button>}</header>
    {error && <p className="offline">{error}</p>}
    <main>
      {user?.role === "admin" ? <Admin token={user.token} info={info} />
        : user ? <Voting user={user} info={info} refresh={load} />
        : page === "login" ? <Login done={save} back={() => setPage("home")} />
        : <><h1>Choose your student leaders</h1><button className="big" onClick={() => setPage("login")}>Vote / Log in</button><Cards parties={info.parties} /></>}
    </main>
    <footer>Made by Ozone students</footer>
  </>);
}

function Login({ done, back }: { done: (u: User) => void; back: () => void }) {
  const [u, setU] = useState(""); const [p, setP] = useState(""); const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setBusy(true); setMsg("");
    try { const r: any = await rpc("login", { u: u.trim(), p }); if (!r.error) return done(r); setMsg(r.error); setP(""); }
    catch (err: any) { setMsg(err.message); }
    setBusy(false);
  };
  return (<form className="box panel" onSubmit={go}><h2>Log in</h2>
    <input placeholder="Login email, e.g. ohs-g10-a@ohs.elect" aria-label="Login email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={u} onChange={e => setU(e.target.value)} />
    <input placeholder="PIN or password" aria-label="PIN or password" type="password" autoComplete="off" value={p} onChange={e => setP(e.target.value)} />
    <button className="big" disabled={busy}>Log in</button>
    <button type="button" className="link" onClick={back}>Back</button>
    <p role="alert">{msg}</p></form>);
}

type Student = { id: number; name: string; voted: boolean; teacher: boolean };

function Voting({ user, info, refresh }: { user: User; info: Info; refresh: () => void }) {
  const fetcher = useCallback(() => rpc<{ help: boolean; students: Student[] }>("class_state", { t: user.token }), [user.token]);
  const { data, error, load } = usePoll(fetcher, 2000);
  const [q, setQ] = useState(""); const [who, setWho] = useState<Student | null>(null);
  const [away, setAway] = useState(0); const [picks, setPicks] = useState<number[]>([]);
  const [review, setReview] = useState(false);
  const [thanks, setThanks] = useState(false); const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(""); const [help, setHelp] = useState(0);
  const sendHelp = (v: boolean) => rpc("set_help", { t: user.token, v }).then(load, e => setMsg(e.message));
  useEffect(() => { if (!away) return; const id = setTimeout(() => setAway(away - 1), 1000); return () => clearTimeout(id); }, [away]);
  useEffect(() => { if (!help) return; const id = setTimeout(() => { if (help === 1) sendHelp(true); setHelp(help - 1); }, 1000); return () => clearTimeout(id); }, [help]);
  const reset = () => { setWho(null); setPicks([]); setReview(false); setQ(""); setMsg(""); setThanks(false); };
  const choose = (s: Student) => { unlockSound(); setMsg(""); setWho(s); setAway(s.teacher ? 0 : 3); };
  const toggle = (p: Party) => setPicks(old => old.includes(p.id) ? old.filter(id => id !== p.id) : old.length < MAX_CHOICES ? [...old, p.id] : old);
  const confirm = async () => {
    unlockSound(); setBusy(true); setMsg("");
    try { await rpc("cast_vote", { t: user.token, s: who!.id, picks }); await load(); beep(); setReview(false); setThanks(true); setTimeout(reset, 2500); refresh(); }
    catch (e: any) { setMsg(e.message); setReview(false); }
    setBusy(false);
  };
  const helpButton = <button className="help" onClick={() => help ? setHelp(0) : data?.help ? sendHelp(false) : setHelp(3)}>
    {help ? `Sending in ${help}… tap to cancel` : data?.help ? "Help is coming. Tap to cancel" : "Help"}</button>;
  if (info.status !== "running") return <div className="box panel"><h2>{info.status === "paused" ? "Voting is paused" : info.status === "ready" ? "Waiting for the election to start" : "The election has ended"}</h2>{helpButton}</div>;
  if (thanks) return <div className="cover ok"><div className="tick">✓</div><h1>Thank you</h1><p>Your vote is in.</p></div>;
  if (who && away) return <div className="cover"><h1>Teacher, please turn away</h1><p>Give the phone to {who.name}</p><div className="count">{away}</div></div>;
  if (who) return (<><h2>{who.name}, choose up to {MAX_CHOICES} parties</h2><p>{picks.length} of {MAX_CHOICES} chosen. Pick at least {MIN_CHOICES}. Tap again to remove.</p>
    <button onClick={reset}>Go back</button><p role="alert">{msg}</p>
    <Cards parties={info.parties} pick={toggle} chosen={picks} />
    <button className="big" disabled={picks.length < MIN_CHOICES} onClick={() => setReview(true)}>Continue</button>
    {review && <div className="cover"><h2>Your choices</h2>
      {info.parties.filter(p => picks.includes(p.id)).map(p => <p key={p.id}>{p.id}. {p.name}</p>)}
      <button className="big" disabled={busy} onClick={confirm}>Confirm</button><button disabled={busy} onClick={() => setReview(false)}>Change</button></div>}</>);
  if (!data) return <p>{error || "Loading…"}</p>;
  const teacher = data.students.find(s => s.teacher);
  if (teacher && !teacher.voted) return (<div className="box panel"><h2>Class {user.label}</h2>
    <p>The teacher votes first. Then students can vote.</p>
    <p role="alert">{msg || error}</p>
    <button className="big" onClick={() => choose(teacher)}>Teacher vote</button>
    {helpButton}</div>);
  const found = data.students.filter(s => !s.teacher && s.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (<div className="box panel"><h2>Class {user.label}</h2>
    <input type="search" placeholder="Type the student's name" aria-label="Student name" value={q} onChange={e => setQ(e.target.value)} />
    <p role="alert">{msg || error}</p>
    <ul>{q && found.map(s => <li key={s.id}><button disabled={s.voted} onClick={() => choose(s)}>{s.name}{s.voted && " (voted)"}</button></li>)}</ul>
    {helpButton}</div>);
}