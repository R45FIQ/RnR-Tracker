"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface AnalyticsChartsData {
  selected_category: string;
  selected_category_name: string;
  ranking_chart: Array<{
    name: string;
    score: number;
    eligibility_status: string;
    original_rank: number | null;
  }>;
  score_distribution: Array<{ bucket: string; count: number }>;
  category_counts: Array<{
    category_code: string;
    category_name: string;
    eligible: number;
    excluded: number;
    incomplete: number;
  }>;
  department_comparison: Array<{ name: string; score: number | null }>;
  cross_quarter_comparison: Array<{
    label: string;
    average_score: number | null;
    max_score: number | null;
  }>;
}

export function AnalyticsCharts({ data }: { data: AnalyticsChartsData }) {
  const hasDepts = data.department_comparison.length > 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="border border-border-subtle rounded-md p-4 bg-white">
        <h3 className="font-display font-semibold text-sm text-ink-primary mb-2">
          Ranking skor kandidat: {data.selected_category_name || data.selected_category}
        </h3>
        <div className="h-64 w-full">
          {data.ranking_chart.length === 0 ? (
            <p className="text-xs text-ink-secondary pt-6">
              Belum ada skor terhitung untuk kategori ini.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.ranking_chart} layout="vertical" margin={{ left: 20, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={120}
                  tick={{ fontSize: 11, fill: "#0F1B2D" }}
                />
                <Tooltip />
                <Bar dataKey="score" name="Total Result">
                  {data.ranking_chart.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.eligibility_status === "EXCLUDED" ? "#991B1B" : "#0B2545"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="border border-border-subtle rounded-md p-4 bg-white">
        <h3 className="font-display font-semibold text-sm text-ink-primary mb-2">
          Sebaran nilai total kandidat pada kategori terpilih
        </h3>
        <div className="h-64 w-full">
          {data.score_distribution.length === 0 ? (
            <p className="text-xs text-ink-secondary pt-6">
              Belum ada distribusi nilai untuk ditampilkan.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.score_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="bucket" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                <Tooltip />
                <Bar dataKey="count" name="Jumlah Kandidat" fill="#274C77" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="border border-border-subtle rounded-md p-4 bg-white">
        <h3 className="font-display font-semibold text-sm text-ink-primary mb-2">
          Jumlah kandidat eligible vs excluded per kategori R&amp;R
        </h3>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.category_counts}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="category_name" tick={{ fontSize: 10, fill: "#475569" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="eligible" stackId="a" name="Eligible" fill="#065F46" />
              <Bar dataKey="excluded" stackId="a" name="Excluded" fill="#991B1B" />
              <Bar dataKey="incomplete" stackId="a" name="Incomplete" fill="#92400E" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="border border-border-subtle rounded-md p-4 bg-white">
        <h3 className="font-display font-semibold text-sm text-ink-primary mb-2">
          {hasDepts
            ? "Perbandingan skor antar Department (Demonstrating Integrity)"
            : "Tren rata-rata skor antarperiode"}
        </h3>
        <div className="h-64 w-full">
          {hasDepts ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.department_comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                <Tooltip />
                <Bar dataKey="score" name="Skor Department" fill="#025EB8" />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.cross_quarter_comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="average_score"
                  name="Rata-rata Skor"
                  stroke="#0B2545"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
