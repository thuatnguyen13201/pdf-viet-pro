import React from "react";
import { SplitPdfWorkspace } from "@/components/pdf/SplitPdfWorkspace";

export const metadata = {
  title: "Tách PDF - OFFICE AI PRO",
  description:
    "Tách tài liệu PDF thành nhiều file riêng biệt theo khoảng trang, từng trang hoặc chia đều theo nhóm trang.",
};

export default function SplitPdfPage() {
  return <SplitPdfWorkspace />;
}
