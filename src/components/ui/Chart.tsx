"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLORS = ["#6366f1", "#10b981", "#f59e0b", "#f43f5e", "#0ea5e9", "#a855f7"];

export type ChartSpec = {
  type: "bar" | "line";
  x: string;
  series: { key: string; label: string }[];
};

/** One chart component for the dashboard and every report. */
export function Chart({ spec, data, height = 260 }: { spec: ChartSpec; data: Record<string, unknown>[]; height?: number }) {
  if (!data.length) return null;
  const common = (
    <>
      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
      <XAxis dataKey={spec.x} tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={{ stroke: "#cbd5e1" }} />
      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} width={48} />
      <Tooltip cursor={{ fill: "#eef2ff" }} contentStyle={{ borderRadius: 10, fontSize: 12, border: "1px solid #e2e8f0", boxShadow: "0 8px 24px -8px rgba(15,23,42,.15)" }} />
      {spec.series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
    </>
  );
  return (
    <div style={{ width: "100%", height }}>
      <ResponsiveContainer>
        {spec.type === "line" ? (
          <LineChart data={data}>
            {common}
            {spec.series.map((s, i) => (
              <Line key={s.key} dataKey={s.key} name={s.label} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={false} />
            ))}
          </LineChart>
        ) : (
          <BarChart data={data}>
            {common}
            {spec.series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLORS[i % COLORS.length]} radius={[4, 4, 0, 0]} maxBarSize={40} />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
