"""Auth endpoints (/api/v1/auth/*)."""
from fastapi import APIRouter, Depends, Request, status

from src.dependencies.auth import get_current_user
from src.schemas import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    LogoutRequest,
    MessageResponse,
    RefreshTokenRequest,
    RegisterRequest,
    RequestOtpRequest,
    VerifyOtpRequest,
    VerifyOtpResponse,
    CompleteSignupRequest,
    ResetPasswordRequest,
    TokenPairResponse,
)
from src.services.auth_service import AuthService

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _ok(data, status_code: int = 200) -> dict:
    return {"status": "success", "data": data}


@router.post(
    "/register",
    response_model=None,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new platform user",
)
async def register(payload: RegisterRequest) -> dict:
    session = await AuthService().register(
        full_name=payload.full_name,
        email=payload.email,
        password=payload.password,
        phone=payload.phone,
        accessible_modules=list(payload.accessible_modules),
        role=payload.role,
        medical_council_id=payload.medical_council_id,
        specialization=payload.specialization,
        clinic_name=payload.clinic_name,
        invited_by_admin_id=payload.invited_by_admin_id,
    )
    return _ok(TokenPairResponse(**session).model_dump(mode="json"), 201)


@router.post(
    "/request-otp",
    summary="Request OTP for signup",
)
async def request_otp(payload: RequestOtpRequest) -> dict:
    await AuthService().request_otp(email=payload.email)
    return _ok(MessageResponse(message="If the email is valid, an OTP will be sent").model_dump())


@router.post(
    "/verify-otp",
    summary="Verify OTP and get signup token",
)
async def verify_otp(payload: VerifyOtpRequest) -> dict:
    token = await AuthService().verify_otp(email=payload.email, otp=payload.otp)
    return _ok(VerifyOtpResponse(signup_token=token).model_dump())


@router.post(
    "/complete-signup",
    summary="Complete signup with token and profile info",
)
async def complete_signup(payload: CompleteSignupRequest) -> dict:
    session = await AuthService().complete_signup(
        signup_token=payload.signup_token,
        full_name=payload.full_name,
        password=payload.password,
        phone=payload.phone,
        accessible_modules=payload.accessible_modules,
        role=payload.role,
        medical_council_id=payload.medical_council_id,
        specialization=payload.specialization,
        clinic_name=payload.clinic_name,
        invited_by_admin_id=payload.invited_by_admin_id,
    )
    return _ok(TokenPairResponse(**session).model_dump(mode="json"), 201)


@router.post("/login", summary="Login with email + password")
async def login(payload: LoginRequest) -> dict:
    session = await AuthService().login(
        email=payload.email, password=payload.password
    )
    return _ok(TokenPairResponse(**session).model_dump(mode="json"))


@router.post("/refresh-token", summary="Rotate refresh token, issue new pair")
async def refresh_token(payload: RefreshTokenRequest) -> dict:
    session = await AuthService().refresh(refresh_token=payload.refresh_token)
    return _ok(TokenPairResponse(**session).model_dump(mode="json"))


@router.post("/logout", summary="Revoke refresh token (idempotent)")
async def logout(
    payload: LogoutRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    await AuthService().logout(user_id=user["id"], refresh_token=payload.refresh_token)
    return _ok(MessageResponse(message="Logged out").model_dump())


@router.get("/me", summary="Current authenticated user")
async def me(user: dict = Depends(get_current_user)) -> dict:
    return _ok(user)


@router.patch("/me", summary="Update own profile (name, phone, club name)")
async def update_me(
    payload: dict,
    user: dict = Depends(get_current_user),
) -> dict:
    club_name = payload["club_name"] if "club_name" in payload else payload.get("clubName")
    updated = await AuthService().update_profile(
        user_id=user["id"],
        full_name=payload.get("full_name"),
        phone=payload.get("phone"),
        club_name=club_name,
        medical_council_id=payload.get("medical_council_id"),
        specialization=payload.get("specialization"),
        clinic_name=payload.get("clinic_name"),
        notification_preferences=payload.get("notification_preferences"),
    )
    return _ok(updated)


@router.post("/change-password", summary="Change own password (revokes sessions)")
async def change_password(
    payload: ChangePasswordRequest,
    user: dict = Depends(get_current_user),
) -> dict:
    await AuthService().change_password(
        user_id=user["id"],
        current_password=payload.current_password,
        new_password=payload.new_password,
    )
    return _ok(MessageResponse(message="Password updated").model_dump())


@router.post("/forgot-password", summary="Request a password reset token")
async def forgot_password(payload: ForgotPasswordRequest) -> dict:
    result = await AuthService().forgot_password(email=payload.email)
    return _ok(ForgotPasswordResponse(**result).model_dump())


@router.post("/reset-password", summary="Reset password using a reset token")
async def reset_password(payload: ResetPasswordRequest) -> dict:
    await AuthService().reset_password(
        token=payload.token, new_password=payload.new_password
    )
    return _ok(MessageResponse(message="Password has been reset").model_dump())


@router.get("/sessions", summary="List active sessions for current user")
async def get_sessions(user: dict = Depends(get_current_user)) -> dict:
    sessions = await AuthService().get_active_sessions(user_id=user["id"])
    return _ok(sessions)


@router.delete("/sessions/{sessionId}", summary="Revoke a specific session")
async def revoke_session(sessionId: str, user: dict = Depends(get_current_user)) -> dict:
    await AuthService().revoke_session(user_id=user["id"], session_id=sessionId)
    return _ok(MessageResponse(message="Session revoked").model_dump())


@router.get("/activity", summary="List login activity logs for current user")
async def get_activity(user: dict = Depends(get_current_user)) -> dict:
    activity = await AuthService().get_login_activity(user_id=user["id"])
    return _ok(activity)
