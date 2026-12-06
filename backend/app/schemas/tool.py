from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class ToolItemSchema(BaseModel):
    tool_number: int
    slug: str
    name: str
    description: str
    category_slug: str
    category_name: str
    status: Literal["active", "planned", "maintenance"]
    is_popular: bool
    is_guest_allowed: bool
    max_file_size_mb: int = 50
    href: str


class ToolCategorySchema(BaseModel):
    slug: str
    name: str
    description: str
    tool_count: int
    tools: list[ToolItemSchema]


class ToolCatalogResponse(BaseModel):
    total_tools: int
    active_tools: int
    max_upload_size_mb: int = 50
    categories: list[ToolCategorySchema]
