"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Loader2, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { toolService } from "@/services/toolService";
import type { ToolCatalog } from "@/types";

function AllToolsContent() {
  const searchParams = useSearchParams();
  const initialCategory = searchParams.get("category") || "all";
  const [catalog, setCatalog] = useState<ToolCatalog | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const paramCat = searchParams.get("category") || "all";
    setSelectedCategory(paramCat);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    toolService
      .getCatalog()
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch(() => {
        if (active)
          setErrorMsg(
            "Không tải được danh mục công cụ từ API Backend. Hãy đảm bảo máy chủ FastAPI đang chạy."
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleCategories =
    catalog?.categories.filter(
      (c) => selectedCategory === "all" || c.slug === selectedCategory
    ) || [];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Tất cả 48 công cụ PDF VIỆT PRO
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Trạng thái hiển thị trung thực theo từng giai đoạn triển khai — không tạo nút giả.
          </p>
        </div>
        {catalog && (
          <div className="text-xs font-semibold text-slate-600">
            Đang hoạt động: <span className="text-[#16A36A]">{catalog.active_tools}</span> /{" "}
            {catalog.total_tools} công cụ
          </div>
        )}
      </div>

      {loading && (
        <div className="mt-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-[#1769D2]" />
          Đang tải danh mục công cụ...
        </div>
      )}

      {errorMsg && (
        <div className="mt-6 flex items-center gap-2 rounded-2xl bg-red-50 p-4 text-sm text-[#DC2626]">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {catalog && (
        <>
          <div className="mt-6 flex flex-wrap gap-2">
            <button
              onClick={() => setSelectedCategory("all")}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                selectedCategory === "all"
                  ? "bg-[#1769D2] text-white"
                  : "bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              Tất cả ({catalog.total_tools})
            </button>
            {catalog.categories.map((cat) => (
              <button
                key={cat.slug}
                onClick={() => setSelectedCategory(cat.slug)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition-colors ${
                  selectedCategory === cat.slug
                    ? "bg-[#1769D2] text-white"
                    : "bg-white text-slate-600 hover:bg-slate-100"
                }`}
              >
                {cat.name} ({cat.tool_count})
              </button>
            ))}
          </div>

          <div className="mt-8 space-y-10">
            {visibleCategories.map((cat) => (
              <section key={cat.slug}>
                <div className="mb-4">
                  <h2 className="text-lg font-bold text-slate-900">{cat.name}</h2>
                  <p className="text-xs text-slate-500">{cat.description}</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {cat.tools.map((tool) => (
                    <Card key={tool.slug} className="flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-400">
                            #{tool.tool_number}
                          </span>
                          <Badge tone={tool.status === "active" ? "success" : "neutral"}>
                            {tool.status === "active" ? "Sẵn sàng" : "Giai đoạn sau"}
                          </Badge>
                        </div>
                        <h3 className="mt-2 text-sm font-bold text-slate-900">{tool.name}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {tool.description}
                        </p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-slate-100">
                        {tool.status === "active" ? (
                          <Link
                            href={tool.href}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1769D2] hover:underline"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            Mở công cụ ngay →
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">
                            Đang phát triển theo lộ trình Giai đoạn 3–5
                          </span>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function AllToolsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10 text-sm text-slate-500 sm:px-6">
          Đang tải danh mục công cụ...
        </div>
      }
    >
      <AllToolsContent />
    </Suspense>
  );
}
