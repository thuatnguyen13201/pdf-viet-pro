from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.schemas.common import ApiResponse
from app.schemas.tool import ToolCatalogResponse
from app.services.tool_catalog_service import ToolCatalogService

router = APIRouter(prefix="/tools", tags=["Danh mục 48 công cụ"])


@router.get(
    "",
    response_model=ApiResponse[ToolCatalogResponse],
    summary="Lấy danh sách toàn bộ 48 công cụ theo 7 nhóm",
)
def list_tools(db: Session = Depends(get_db)) -> ApiResponse[ToolCatalogResponse]:
    catalog = ToolCatalogService().get_catalog(db=db)
    return ApiResponse(success=True, data=catalog)
