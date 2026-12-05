import React from "react";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-20 text-center">
      <span className="text-5xl font-extrabold text-[#1769D2]">404</span>
      <h1 className="mt-3 text-xl font-bold text-slate-900">Không tìm thấy trang</h1>
      <p className="mt-2 text-sm text-slate-600">
        Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển.
      </p>
      <Link
        href="/"
        className="mt-6 rounded-xl bg-[#1769D2] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1255AC]"
      >
        Quay về trang chủ
      </Link>
    </div>
  );
}
