import { useState, useEffect, useRef, useCallback } from "react";

// ── Types ──────────────────────────────────────────────────────────────────
interface SensorReading {
  temperature: number; // °C
  vibration: number;   // mm/s RMS
  current: number;     // A
  timestamp: Date;
}

interface Machine {
  id: string;
  name: string;
  type: "3D Printer" | "CNC Mill" | "Air Compressor";
  icon: string;
  status: "running" | "idle" | "warning" | "fault";
  history: SensorReading[];
  thresholds: { temp: number; vibration: number; current: number };
}

// ── Helpers ────────────────────────────────────────────────────────────────
const rand = (min: number, max: number, dec = 1) =>
  parseFloat((Math.random() * (max - min) + min).toFixed(dec));

const generateReading = (machine: Machine): SensorReading => {
  const base = {
    "3D Printer": { temp: [180, 230], vibration: [0.1, 0.8], current: [1.2, 3.5] },
    "CNC Mill":   { temp: [55, 95],   vibration: [1.5, 6.0], current: [8, 18]   },
    "Air Compressor": { temp: [60, 100], vibration: [0.8, 3.5], current: [12, 22] },
  }[machine.type];

  const spike = Math.random() < 0.08; // 8% chance of anomaly spike
  return {
    temperature: rand(base.temp[0], base.temp[1] + (spike ? 15 : 0)),
    vibration:   rand(base.vibration[0], base.vibration[1] + (spike ? 2 : 0), 2),
    current:     rand(base.current[0],   base.current[1] + (spike ? 5 : 0)),
    timestamp:   new Date(),
  };
};

const deriveStatus = (r: SensorReading, t: Machine["thresholds"]): Machine["status"] => {
  if (r.temperature > t.temp * 1.15 || r.vibration > t.vibration * 1.15 || r.current > t.current * 1.15) return "fault";
  if (r.temperature > t.temp || r.vibration > t.vibration || r.current > t.current) return "warning";
  if (r.temperature < 30 && r.vibration < 0.3) return "idle";
  return "running";
};

const fmtTime = (d: Date) =>
  d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

const statusColor: Record<Machine["status"], string> = {
  running: "#00f5a0",
  idle:    "#7dd3fc",
  warning: "#fbbf24",
  fault:   "#f87171",
};

const statusLabel: Record<Machine["status"], string> = {
  running: "RUNNING",
  idle:    "IDLE",
  warning: "WARNING",
  fault:   "FAULT",
};

// ── Initial Machine Data ───────────────────────────────────────────────────
const INITIAL_MACHINES: Omit<Machine, "history" | "status">[] = [
  {
    id: "m1",
    name: "PRUSA MK4",
    type: "3D Printer",
    icon: "⬡",
    thresholds: { temp: 220, vibration: 0.7, current: 3.2 },
  },
  {
    id: "m2",
    name: "HAAS VF-2",
    type: "CNC Mill",
    icon: "⚙",
    thresholds: { temp: 85, vibration: 5.0, current: 16 },
  },
  {
    id: "m3",
    name: "ATLAS GA-11",
    type: "Air Compressor",
    icon: "◎",
    thresholds: { temp: 90, vibration: 3.0, current: 20 },
  },
];

// ── Sparkline ──────────────────────────────────────────────────────────────
function Sparkline({ data, color, height = 40 }: { data: number[]; color: string; height?: number }) {
  if (data.length < 2) return <div style={{ height }} />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const w = 120;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = height - ((v - min) / range) * (height - 4) - 2;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg width={w} height={height} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={`g-${color.replace("#","")}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ── Gauge ──────────────────────────────────────────────────────────────────
function Gauge({ value, max, label, unit, color }: { value: number; max: number; label: string; unit: string; color: string }) {
  const pct = Math.min(value / max, 1);
  const r = 28;
  const circ = 2 * Math.PI * r;
  const dash = circ * pct;
  const bg = circ;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <svg width={72} height={72} viewBox="0 0 72 72">
        <circle cx="36" cy="36" r={r} fill="none" stroke="#1e293b" strokeWidth="6" />
        <circle
          cx="36" cy="36" r={r}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeDasharray={`${dash} ${bg}`}
          strokeLinecap="round"
          transform="rotate(-90 36 36)"
          style={{ transition: "stroke-dasharray 0.6s cubic-bezier(.4,0,.2,1)" }}
        />
        <text x="36" y="40" textAnchor="middle" fill="#f1f5f9" fontSize="11" fontFamily="'JetBrains Mono', monospace" fontWeight="700">
          {value.toFixed(1)}
        </text>
      </svg>
      <span style={{ fontSize: 10, color: "#94a3b8", fontFamily: "'JetBrains Mono', monospace", letterSpacing: 1 }}>
        {label} {unit}
      </span>
    </div>
  );
}

// ── Alert Badge ────────────────────────────────────────────────────────────
function AlertBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span style={{
      background: "#f87171",
      color: "#fff",
      borderRadius: 999,
      fontSize: 10,
      fontFamily: "'JetBrains Mono', monospace",
      fontWeight: 700,
      padding: "1px 6px",
      marginLeft: 6,
      animation: "pulse 1.5s ease-in-out infinite",
    }}>
      {count}
    </span>
  );
}

// ── Machine Card ───────────────────────────────────────────────────────────
function MachineCard({ machine, selected, onClick }: { machine: Machine; selected: boolean; onClick: () => void }) {
  const latest = machine.history[machine.history.length - 1];
  const color = statusColor[machine.status];
  const temps = machine.history.slice(-20).map(r => r.temperature);
  const vibs  = machine.history.slice(-20).map(r => r.vibration);
  const amps  = machine.history.slice(-20).map(r => r.current);

  return (
    <div
      onClick={onClick}
      style={{
        background: selected ? "rgba(0,245,160,0.04)" : "rgba(15,23,42,0.8)",
        border: `1px solid ${selected ? color : "rgba(51,65,85,0.8)"}`,
        borderRadius: 12,
        padding: "20px",
        cursor: "pointer",
        transition: "all 0.3s ease",
        backdropFilter: "blur(12px)",
        boxShadow: selected ? `0 0 20px ${color}22` : "0 2px 8px rgba(0,0,0,0.4)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* status glow bar */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, height: 2,
        background: color,
        opacity: machine.status === "running" ? 0.8 : 1,
      }} />

      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
            <span style={{ fontSize: 18, filter: `drop-shadow(0 0 4px ${color})` }}>{machine.icon}</span>
            <span style={{ fontFamily: "'Space Mono', monospace", fontSize: 13, fontWeight: 700, color: "#f1f5f9", letterSpacing: 1 }}>
              {machine.name}
            </span>
          </div>
          <span style={{ fontSize: 10, color: "#64748b", fontFamily: "'JetBrains Mono', monospace", letterSpacing: 1 }}>
            {machine.type.toUpperCase()}
          </span>
        </div>
        <div style={{
          background: `${color}22`,
          border: `1px solid ${color}55`,
          borderRadius: 6,
          padding: "3px 8px",
          fontSize: 9,
          fontFamily: "'JetBrains Mono', monospace",
          color: color,
          fontWeight: 700,
          letterSpacing: 1.5,
          display: "flex",
          alignItems: "center",
          gap: 5,
        }}>
          <span style={{
            width: 5, height: 5, borderRadius: "50%", background: color,
            animation: machine.status === "running" ? "blink 1.2s ease-in-out infinite" : "none",
            display: "inline-block",
          }} />
          {statusLabel[machine.status]}
        </div>
      </div>

      {/* Gauges */}
      {latest && (
        <div style={{ display: "flex", justifyContent: "space-around", marginBottom: 16 }}>
          <Gauge value={latest.temperature} max={machine.thresholds.temp * 1.2} label="TEMP" unit="°C" color="#f97316" />
          <Gauge value={latest.vibration} max={machine.thresholds.vibration * 1.5} label="VIB" unit="mm/s" color="#a78bfa" />
          <Gauge value={latest.current} max={machine.thresholds.current * 1.2} label="AMP" unit="A" color="#38bdf8" />
        </div>
      )}

      {/* Sparklines */}
      <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
        <Sparkline data={temps} color="#f97316" />
        <Sparkline data={vibs} color="#a78bfa" />
        <Sparkline data={amps} color="#38bdf8" />
      </div>

      {/* Last update */}
      {latest && (
        <div style={{ marginTop: 10, fontSize: 9, color: "#475569", fontFamily: "'JetBrains Mono', monospace", textAlign: "right" }}>
          LAST UPDATE · {fmtTime(latest.timestamp)}
        </div>
      )}
    </div>
  );
}

// ── Alert Log ──────────────────────────────────────────────────────────────
interface AlertEntry { id: string; machine: string; type: string; value: string; time: Date; severity: "warning" | "fault" }

// ── Main Dashboard ─────────────────────────────────────────────────────────
export default function ServoSight() {
  const [machines, setMachines] = useState<Machine[]>(() =>
    INITIAL_MACHINES.map(m => {
      const init = generateReading({ ...m, history: [], status: "idle" } as Machine);
      const machine = { ...m, history: [init], status: "idle" as Machine["status"] };
      machine.status = deriveStatus(init, m.thresholds);
      return machine;
    })
  );

  const [selected, setSelected] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AlertEntry[]>([]);
  const [countdown, setCountdown] = useState(30);
  const [showAlerts, setShowAlerts] = useState(false);
  const [tick, setTick] = useState(0);
  const alertIdRef = useRef(0);

  // Countdown every second
  useEffect(() => {
    const id = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) { setTick(t => t + 1); return 30; }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Update readings every 30s (simulated by tick)
  useEffect(() => {
    setMachines(prev =>
      prev.map(m => {
        const reading = generateReading(m);
        const status = deriveStatus(reading, m.thresholds);
        const history = [...m.history.slice(-59), reading];

        // Generate alerts
        if (status === "warning" || status === "fault") {
          const sev = status as "warning" | "fault";
          const checks = [
            { key: "temperature", val: reading.temperature, thr: m.thresholds.temp, unit: "°C" },
            { key: "vibration",   val: reading.vibration,   thr: m.thresholds.vibration, unit: "mm/s" },
            { key: "current",     val: reading.current,     thr: m.thresholds.current, unit: "A" },
          ];
          checks.forEach(c => {
            if (c.val > c.thr) {
              setAlerts(a => [
                { id: String(++alertIdRef.current), machine: m.name, type: c.key.toUpperCase(), value: `${c.val.toFixed(1)} ${c.unit}`, time: new Date(), severity: sev },
                ...a.slice(0, 49),
              ]);
            }
          });
        }

        return { ...m, history, status };
      })
    );
  }, [tick]);

  const selectedMachine = machines.find(m => m.id === selected);
  const totalAlerts = alerts.length;
  const faultCount = machines.filter(m => m.status === "fault").length;
  const warnCount  = machines.filter(m => m.status === "warning").length;
  const runCount   = machines.filter(m => m.status === "running").length;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Mono:wght@400;700&family=JetBrains+Mono:wght@400;600;700&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { background: #020817; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #0f172a; }
        ::-webkit-scrollbar-thumb { background: #1e3a5f; border-radius: 2px; }
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0.2} }
        @keyframes pulse { 0%,100%{transform:scale(1)} 50%{transform:scale(1.1)} }
        @keyframes scan {
          0% { transform: translateY(-100%); }
          100% { transform: translateY(100vh); }
        }
        @keyframes fadeIn { from{opacity:0;transform:translateY(8px)} to{opacity:1;transform:translateY(0)} }
        .card-enter { animation: fadeIn 0.4s ease forwards; }
        .alert-row { animation: fadeIn 0.3s ease forwards; }
      `}</style>

      <div style={{
        minHeight: "100vh",
        background: "linear-gradient(135deg, #020817 0%, #0a0f1e 50%, #020817 100%)",
        color: "#f1f5f9",
        fontFamily: "'JetBrains Mono', monospace",
        position: "relative",
        overflow: "hidden",
      }}>
        {/* Grid overlay */}
        <div style={{
          position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0,
          backgroundImage: `
            linear-gradient(rgba(0,245,160,0.03) 1px, transparent 1px),
            linear-gradient(90deg, rgba(0,245,160,0.03) 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px",
        }} />

        {/* Scan line */}
        <div style={{
          position: "fixed", left: 0, right: 0, height: 2, zIndex: 1,
          background: "linear-gradient(90deg, transparent, rgba(0,245,160,0.15), transparent)",
          animation: "scan 6s linear infinite",
          pointerEvents: "none",
        }} />

        <div style={{ position: "relative", zIndex: 2, maxWidth: 1400, margin: "0 auto", padding: "24px 24px" }}>

          {/* ── Top Bar ── */}
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 28,
            paddingBottom: 16,
            borderBottom: "1px solid rgba(51,65,85,0.5)",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{
                width: 36, height: 36, borderRadius: 8,
                background: "linear-gradient(135deg, #00f5a0, #00d4ff)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 18, fontWeight: 700, color: "#020817",
              }}>S</div>
              <div>
                <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 18, fontWeight: 700, letterSpacing: 2, color: "#f1f5f9" }}>
                  SERVO<span style={{ color: "#00f5a0" }}>·</span>SIGHT
                </div>
                <div style={{ fontSize: 9, color: "#475569", letterSpacing: 2 }}>INDUSTRIAL IoT MONITORING SYSTEM</div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
              {/* Stats */}
              {[
                { label: "RUNNING", val: runCount, color: "#00f5a0" },
                { label: "WARNING", val: warnCount, color: "#fbbf24" },
                { label: "FAULT",   val: faultCount, color: "#f87171" },
              ].map(s => (
                <div key={s.label} style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 20, fontWeight: 700, color: s.color, fontFamily: "'Space Mono', monospace" }}>{s.val}</div>
                  <div style={{ fontSize: 8, color: "#475569", letterSpacing: 1 }}>{s.label}</div>
                </div>
              ))}

              {/* Countdown */}
              <div style={{
                background: "rgba(0,245,160,0.06)",
                border: "1px solid rgba(0,245,160,0.2)",
                borderRadius: 8, padding: "8px 14px", textAlign: "center",
              }}>
                <div style={{
                  fontSize: 22, fontWeight: 700, color: "#00f5a0",
                  fontFamily: "'Space Mono', monospace",
                  transition: "color 0.3s",
                  ...(countdown <= 5 ? { color: "#f87171" } : {}),
                }}>{String(countdown).padStart(2, "0")}s</div>
                <div style={{ fontSize: 8, color: "#475569", letterSpacing: 1 }}>NEXT POLL</div>
              </div>

              {/* Alerts btn */}
              <button
                onClick={() => setShowAlerts(v => !v)}
                style={{
                  background: showAlerts ? "rgba(248,113,113,0.15)" : "rgba(15,23,42,0.8)",
                  border: `1px solid ${showAlerts ? "#f87171" : "rgba(51,65,85,0.8)"}`,
                  borderRadius: 8, padding: "8px 16px", cursor: "pointer",
                  color: showAlerts ? "#f87171" : "#94a3b8",
                  fontFamily: "'JetBrains Mono', monospace", fontSize: 11, fontWeight: 700,
                  display: "flex", alignItems: "center", gap: 6,
                  transition: "all 0.2s",
                }}
              >
                ⚠ ALERTS <AlertBadge count={alerts.filter(a => a.severity === "fault").length} />
              </button>
            </div>
          </div>

          {/* ── Layout ── */}
          <div style={{ display: "grid", gridTemplateColumns: showAlerts ? "1fr 320px" : "1fr", gap: 20 }}>
            <div>
              {/* Machine cards grid */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))", gap: 16, marginBottom: 24 }}>
                {machines.map(m => (
                  <MachineCard
                    key={m.id}
                    machine={m}
                    selected={selected === m.id}
                    onClick={() => setSelected(s => s === m.id ? null : m.id)}
                  />
                ))}
              </div>

              {/* Detail panel */}
              {selectedMachine && (
                <div className="card-enter" style={{
                  background: "rgba(10,15,30,0.9)",
                  border: `1px solid ${statusColor[selectedMachine.status]}44`,
                  borderRadius: 12, padding: 24,
                  backdropFilter: "blur(12px)",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
                    <div>
                      <div style={{ fontFamily: "'Space Mono', monospace", fontSize: 15, fontWeight: 700, color: "#f1f5f9", letterSpacing: 1 }}>
                        {selectedMachine.icon} {selectedMachine.name} — SENSOR HISTORY
                      </div>
                      <div style={{ fontSize: 9, color: "#475569", letterSpacing: 1, marginTop: 2 }}>
                        LAST {selectedMachine.history.length} READINGS · 30-SECOND INTERVALS
                      </div>
                    </div>
                    <button onClick={() => setSelected(null)} style={{
                      background: "none", border: "1px solid #334155", borderRadius: 6,
                      color: "#64748b", cursor: "pointer", padding: "4px 10px", fontSize: 11,
                    }}>✕ CLOSE</button>
                  </div>

                  {/* Table */}
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid #1e293b" }}>
                          {["#", "TIME", "TEMP (°C)", "VIBRATION (mm/s)", "CURRENT (A)", "STATUS"].map(h => (
                            <th key={h} style={{ padding: "8px 12px", textAlign: "left", color: "#475569", fontWeight: 700, letterSpacing: 1, fontSize: 9 }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[...selectedMachine.history].reverse().slice(0, 15).map((r, i) => {
                          const st = deriveStatus(r, selectedMachine.thresholds);
                          const c = statusColor[st];
                          return (
                            <tr key={i} style={{ borderBottom: "1px solid rgba(30,41,59,0.5)", transition: "background 0.2s" }}>
                              <td style={{ padding: "7px 12px", color: "#334155", fontSize: 9 }}>{selectedMachine.history.length - i}</td>
                              <td style={{ padding: "7px 12px", color: "#64748b", fontFamily: "'JetBrains Mono', monospace" }}>{fmtTime(r.timestamp)}</td>
                              <td style={{ padding: "7px 12px", color: r.temperature > selectedMachine.thresholds.temp ? "#f97316" : "#f1f5f9", fontWeight: 600 }}>{r.temperature.toFixed(1)}</td>
                              <td style={{ padding: "7px 12px", color: r.vibration > selectedMachine.thresholds.vibration ? "#a78bfa" : "#f1f5f9", fontWeight: 600 }}>{r.vibration.toFixed(2)}</td>
                              <td style={{ padding: "7px 12px", color: r.current > selectedMachine.thresholds.current ? "#38bdf8" : "#f1f5f9", fontWeight: 600 }}>{r.current.toFixed(1)}</td>
                              <td style={{ padding: "7px 12px" }}>
                                <span style={{ color: c, fontSize: 9, fontWeight: 700, letterSpacing: 1, background: `${c}15`, padding: "2px 7px", borderRadius: 4 }}>{statusLabel[st]}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* ── Alert Panel ── */}
            {showAlerts && (
              <div className="card-enter" style={{
                background: "rgba(10,15,30,0.9)",
                border: "1px solid rgba(248,113,113,0.2)",
                borderRadius: 12, padding: 20,
                backdropFilter: "blur(12px)",
                maxHeight: "80vh",
                overflowY: "auto",
              }}>
                <div style={{ marginBottom: 16, fontFamily: "'Space Mono', monospace", fontSize: 12, fontWeight: 700, color: "#f87171", letterSpacing: 1 }}>
                  ⚠ ALERT LOG ({alerts.length})
                </div>
                {alerts.length === 0 && (
                  <div style={{ color: "#334155", fontSize: 11, textAlign: "center", paddingTop: 40 }}>No alerts yet.</div>
                )}
                {alerts.map(a => (
                  <div key={a.id} className="alert-row" style={{
                    borderLeft: `3px solid ${a.severity === "fault" ? "#f87171" : "#fbbf24"}`,
                    paddingLeft: 10, marginBottom: 12,
                    paddingBottom: 10, borderBottom: "1px solid rgba(30,41,59,0.5)",
                  }}>
                    <div style={{ fontSize: 9, color: "#64748b", marginBottom: 3 }}>{fmtTime(a.time)}</div>
                    <div style={{ fontSize: 11, color: "#f1f5f9", fontWeight: 600, marginBottom: 2 }}>{a.machine}</div>
                    <div style={{ fontSize: 10, color: a.severity === "fault" ? "#f87171" : "#fbbf24" }}>
                      {a.type} exceeded → {a.value}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div style={{
            marginTop: 28, paddingTop: 16,
            borderTop: "1px solid rgba(30,41,59,0.5)",
            display: "flex", justifyContent: "space-between",
            fontSize: 9, color: "#334155", letterSpacing: 1,
          }}>
            <span>SERVO-SIGHT v1.0 · DEVELOPED BY INDHUMURUGANANTHAM</span>
            <span>MACHINES: {machines.length} · TOTAL READINGS: {machines.reduce((a, m) => a + m.history.length, 0)}</span>
          </div>
        </div>
      </div>
    </>
  );
}
