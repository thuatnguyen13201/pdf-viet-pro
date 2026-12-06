from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import admin, ai, auth, batch, health, image_studio, pdf, tools, users

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(tools.router)
api_router.include_router(pdf.router)
api_router.include_router(image_studio.router)
api_router.include_router(ai.router)
api_router.include_router(batch.router)
api_router.include_router(admin.router)
