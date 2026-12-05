from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response

from app.api.v1.auth import _set_auth_cookie
from app.api.v1.deps import get_client_ip, get_user_repo, require_current_user
from app.core.csrf import generate_csrf_token, set_csrf_cookie
from app.models.user import User
from app.repositories.user_repo import UserRepository
from app.schemas.auth import (
    AuthTokenResponse,
    ChangePasswordRequest,
    UpdateProfileRequest,
    UserProfileDetailResponse,
)
from app.schemas.common import ApiResponse
from app.services.auth_service import AuthService

router = APIRouter(prefix="/users", tags=["Hồ sơ người dùng"])


@router.get(
    "/me",
    response_model=ApiResponse[UserProfileDetailResponse],
    summary="Thông tin chi tiết hồ sơ và thống kê cá nhân",
)
def get_user_profile(
    current_user: User = Depends(require_current_user),
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[UserProfileDetailResponse]:
    data = AuthService(repo).get_profile_detail(current_user)
    return ApiResponse(success=True, data=data)


@router.patch(
    "/me",
    response_model=ApiResponse[UserProfileDetailResponse],
    summary="Cập nhật thông tin hồ sơ người dùng",
)
def update_user_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(require_current_user),
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[UserProfileDetailResponse]:
    data = AuthService(repo).update_profile(current_user, payload)
    return ApiResponse(
        success=True,
        message="Đã cập nhật hồ sơ thành công.",
        data=data,
    )


@router.post(
    "/me/change-password",
    response_model=ApiResponse[AuthTokenResponse],
    summary="Đổi mật khẩu (thu hồi token cũ và cấp phiên mới)",
)
def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    response: Response,
    current_user: User = Depends(require_current_user),
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[AuthTokenResponse]:
    result = AuthService(repo).change_password(
        user=current_user,
        payload=payload,
        ip_address=get_client_ip(request),
    )
    _set_auth_cookie(response, result.access_token)
    set_csrf_cookie(response, generate_csrf_token())
    return ApiResponse(
        success=True,
        message="Đã đổi mật khẩu thành công. Các phiên đăng nhập cũ đã bị thu hồi.",
        data=result,
    )
