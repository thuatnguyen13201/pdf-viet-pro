from __future__ import annotations

from typing import Optional

from urllib.parse import quote

from fastapi import APIRouter, Cookie, Depends, Header, Query, Request, Response, status
from fastapi.responses import RedirectResponse

from app.api.v1.deps import (
    ACCESS_COOKIE_NAME,
    GUEST_COOKIE_NAME,
    get_client_ip,
    get_optional_current_user,
    get_user_repo,
    require_current_user,
)
from app.core.config import get_settings
from app.core.csrf import generate_csrf_token, set_csrf_cookie
from app.core.exceptions import AppException
from app.core.rate_limit import rate_limit_dependency
from app.models.billing_admin import AuditLog
from app.models.user import User
from app.repositories.user_repo import UserRepository
from app.schemas.auth import (
    AuthTokenResponse,
    ForgotPasswordRequest,
    GoogleOAuthCallbackRequest,
    GoogleOAuthCallbackResponse,
    GoogleOAuthStartRequest,
    GoogleOAuthStartResponse,
    GuestSessionResponse,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    UserProfileResponse,
    VerifyEmailRequest,
)
from app.schemas.common import ApiResponse
from app.services.auth_service import AuthService
from app.services.google_oauth_service import GoogleOAuthService

router = APIRouter(prefix="/auth", tags=["Xác thực & Phiên khách"])


def _set_auth_cookie(
    response: Response, token: str, max_age_minutes: Optional[int] = None
) -> None:
    settings = get_settings()
    ttl_minutes = max_age_minutes or settings.access_token_expire_minutes
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=ttl_minutes * 60,
        path="/",
    )


@router.get(
    "/csrf",
    response_model=ApiResponse[dict],
    summary="Cấp CSRF token (Double Submit Cookie)",
)
def get_csrf_token(response: Response) -> ApiResponse[dict]:
    token = generate_csrf_token()
    set_csrf_cookie(response, token)
    return ApiResponse(success=True, data={"csrf_token": token})


@router.post(
    "/register",
    response_model=ApiResponse[AuthTokenResponse],
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("register"))],
    summary="Đăng ký tài khoản thành viên mới",
)
def register(
    payload: RegisterRequest,
    response: Response,
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[AuthTokenResponse]:
    result = AuthService(repo).register(payload)
    _set_auth_cookie(response, result.access_token)
    set_csrf_cookie(response, generate_csrf_token())
    return ApiResponse(
        success=True,
        message="Đăng ký tài khoản thành công.",
        data=result,
    )


@router.post(
    "/login",
    response_model=ApiResponse[AuthTokenResponse],
    dependencies=[Depends(rate_limit_dependency("login"))],
    summary="Đăng nhập tài khoản thành viên",
)
def login(
    payload: LoginRequest,
    response: Response,
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[AuthTokenResponse]:
    result = AuthService(repo).login(payload)
    _set_auth_cookie(response, result.access_token, max_age_minutes=result.expires_in_minutes)
    set_csrf_cookie(response, generate_csrf_token())
    return ApiResponse(
        success=True,
        message="Đăng nhập thành công.",
        data=result,
    )


@router.get(
    "/google/config",
    response_model=ApiResponse[dict],
    summary="Kiểm tra trạng thái & Redirect URI chuẩn của Google OAuth (không lộ Secret)",
)
def google_oauth_config(
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[dict]:
    return ApiResponse(success=True, data=GoogleOAuthService(repo).get_public_config())


@router.post(
    "/google/start",
    response_model=ApiResponse[GoogleOAuthStartResponse],
    dependencies=[Depends(rate_limit_dependency("login"))],
    summary="Khởi tạo URL xác thực Google OAuth 2.0 + PKCE",
)
def google_oauth_start(
    payload: GoogleOAuthStartRequest,
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[GoogleOAuthStartResponse]:
    data = GoogleOAuthService(repo).start_oauth(
        next_path=payload.next_path,
        redirect_origin=payload.redirect_origin,
    )
    return ApiResponse(success=True, data=data)


@router.get(
    "/google/callback",
    dependencies=[Depends(rate_limit_dependency("login"))],
    summary="Xử lý Google OAuth Callback trực tiếp trên Backend (GET redirect, không lộ token trên URL)",
)
def google_oauth_callback_get(
    request: Request,
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    repo: UserRepository = Depends(get_user_repo),
) -> RedirectResponse:
    fe_base = get_settings().frontend_url.rstrip("/")
    if error == "access_denied":
        return RedirectResponse(url=f"{fe_base}/login?notice=google_cancelled", status_code=status.HTTP_302_FOUND)
    if error:
        return RedirectResponse(url=f"{fe_base}/login?oauth_error=GOOGLE_CALLBACK_ERROR", status_code=status.HTTP_302_FOUND)
    if not code or not state:
        return RedirectResponse(url=f"{fe_base}/login?oauth_error=INVALID_OAUTH_CALLBACK", status_code=status.HTTP_302_FOUND)

    try:
        result = GoogleOAuthService(repo).complete_callback(
            code=code,
            state_raw=state,
            ip_address=get_client_ip(request),
        )
    except AppException as exc:
        return RedirectResponse(
            url=f"{fe_base}/login?oauth_error={quote(exc.code, safe='')}",
            status_code=status.HTTP_302_FOUND,
        )

    redirect_resp = RedirectResponse(url=f"{fe_base}{result.next_path}", status_code=status.HTTP_302_FOUND)
    _set_auth_cookie(redirect_resp, result.access_token, max_age_minutes=result.expires_in_minutes)
    set_csrf_cookie(redirect_resp, generate_csrf_token())
    return redirect_resp


@router.post(
    "/google/callback",
    response_model=ApiResponse[GoogleOAuthCallbackResponse],
    dependencies=[Depends(rate_limit_dependency("login"))],
    summary="Hoàn tất xác thực Google OAuth Callback và cấp phiên JWT",
)
def google_oauth_callback(
    payload: GoogleOAuthCallbackRequest,
    request: Request,
    response: Response,
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[GoogleOAuthCallbackResponse]:
    result = GoogleOAuthService(repo).complete_callback(
        code=payload.code,
        state_raw=payload.state,
        ip_address=get_client_ip(request),
    )
    _set_auth_cookie(response, result.access_token, max_age_minutes=result.expires_in_minutes)
    set_csrf_cookie(response, generate_csrf_token())
    return ApiResponse(
        success=True,
        message="Đăng nhập Google thành công.",
        data=result,
    )


@router.post(
    "/logout",
    response_model=ApiResponse[dict],
    summary="Đăng xuất tài khoản",
)
def logout(
    request: Request,
    response: Response,
    current_user: Optional[User] = Depends(get_optional_current_user),
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[dict]:
    if current_user is not None:
        repo.db.add(
            AuditLog(
                actor_user_id=current_user.id,
                action="user_logout",
                resource_type="user",
                resource_id=str(current_user.id),
                ip_address=get_client_ip(request),
            )
        )
        repo.db.commit()
    response.delete_cookie(key=ACCESS_COOKIE_NAME, path="/")
    return ApiResponse(
        success=True,
        message="Đã đăng xuất thành công.",
        data={"logged_out": True},
    )


@router.post(
    "/forgot-password",
    response_model=ApiResponse[dict],
    dependencies=[Depends(rate_limit_dependency("forgot_password"))],
    summary="Yêu cầu liên kết đặt lại mật khẩu",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[dict]:
    AuthService(repo).request_password_reset(
        email=payload.email,
        ip_address=get_client_ip(request),
    )
    return ApiResponse(
        success=True,
        message="Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.",
        data={"requested": True},
    )


@router.post(
    "/reset-password",
    response_model=ApiResponse[dict],
    dependencies=[Depends(rate_limit_dependency("forgot_password"))],
    summary="Đặt lại mật khẩu bằng token một lần",
)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[dict]:
    AuthService(repo).reset_password(payload=payload, ip_address=get_client_ip(request))
    return ApiResponse(
        success=True,
        message="Mật khẩu đã được đặt lại thành công. Vui lòng đăng nhập lại.",
        data={"reset": True},
    )


@router.post(
    "/verify-email",
    response_model=ApiResponse[UserProfileResponse],
    dependencies=[Depends(rate_limit_dependency("email_verification"))],
    summary="Xác minh địa chỉ email bằng token một lần",
)
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[UserProfileResponse]:
    profile = AuthService(repo).verify_email(
        raw_token=payload.token,
        ip_address=get_client_ip(request),
    )
    return ApiResponse(
        success=True,
        message="Đã xác minh email thành công.",
        data=profile,
    )


@router.post(
    "/resend-verification",
    response_model=ApiResponse[dict],
    dependencies=[Depends(rate_limit_dependency("email_verification"))],
    summary="Gửi lại liên kết xác minh email",
)
def resend_verification(
    current_user: User = Depends(require_current_user),
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[dict]:
    AuthService(repo).resend_verification(current_user)
    return ApiResponse(
        success=True,
        message="Đã gửi lại email xác minh. Vui lòng kiểm tra hộp thư.",
        data={"sent": True},
    )


@router.get(
    "/me",
    response_model=ApiResponse[UserProfileResponse],
    summary="Lấy thông tin tài khoản hiện tại",
)
def get_me(
    current_user: User = Depends(require_current_user),
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[UserProfileResponse]:
    profile = AuthService(repo).get_profile(current_user)
    return ApiResponse(success=True, data=profile)


@router.post(
    "/guest",
    response_model=ApiResponse[GuestSessionResponse],
    summary="Khởi tạo hoặc kiểm tra phiên khách vãng lai",
)
def init_guest_session(
    request: Request,
    response: Response,
    x_guest_token: Optional[str] = Header(default=None, alias="X-Guest-Token"),
    guest_cookie: Optional[str] = Cookie(default=None, alias=GUEST_COOKIE_NAME),
    repo: UserRepository = Depends(get_user_repo),
) -> ApiResponse[GuestSessionResponse]:
    settings = get_settings()
    raw_token = x_guest_token or guest_cookie
    session_data, newly_issued_token = AuthService(repo).get_or_create_guest_session(
        existing_raw_token=raw_token,
        ip_address=get_client_ip(request),
        user_agent=request.headers.get("User-Agent"),
    )
    if newly_issued_token:
        response.set_cookie(
            key=GUEST_COOKIE_NAME,
            value=newly_issued_token,
            httponly=True,
            secure=settings.cookie_secure,
            samesite="lax",
            max_age=settings.guest_session_expire_hours * 3600,
            path="/",
        )
    set_csrf_cookie(response, generate_csrf_token())
    return ApiResponse(
        success=True,
        message="Phiên khách đã sẵn sàng.",
        data=session_data,
    )
