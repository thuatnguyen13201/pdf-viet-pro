import React from "react";

export function Badge({
  tone = "primary",
  children,
}: {
  tone?: "primary" | "success" | "warning" | "neutral";
  children: React.ReactNode;
}) {
  const tones = {
    primary: "bg-blue-50 text-[#1769D2] border-blue-200",
    success: "bg-emerald-50 text-[#16A36A] border-emerald-200",
    warning: "bg-amber-50 text-[#B45309] border-amber-200",
    neutral: "bg-slate-100 text-slate-600 border-slate-200",
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
