import logging
import os
import smtplib
import asyncio
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

from src.core.config import get_backend_url, get_frontend_url

logger = logging.getLogger("spond.email")


class EmailService:
    """Service for sending emails. Uses standard Python smtplib with Gmail."""

    @staticmethod
    def _load_env() -> None:
        from dotenv import load_dotenv
        # Do not override explicit OS/container environment variables (e.g. AWS EC2/Docker).
        load_dotenv(override=False)

    def _send_sync_email(self, to_email: str, otp: str, purpose: str) -> None:
        self._load_env()
        
        smtp_email = os.environ.get("SMTP_EMAIL")
        smtp_password = os.environ.get("SMTP_PASSWORD")
        
        if not smtp_email or not smtp_password:
            logger.warning(f"SMTP credentials missing. Mock Email to {to_email} | OTP: {otp}")
            return
            
        try:
            msg = MIMEMultipart()
            msg["From"] = smtp_email
            msg["To"] = to_email
            msg["Subject"] = "Your Verification Code (Spond)"

            body = f"Your verification code for {purpose} is: {otp}\n\nThis code will expire soon. Do not share it with anyone."
            msg.attach(MIMEText(body, "plain"))

            # Standard Gmail SMTP connection
            with smtplib.SMTP("smtp.gmail.com", 587) as server:
                server.starttls()
                server.login(smtp_email, smtp_password)
                server.send_message(msg)
            
            logger.info(f"Successfully sent real OTP email to {to_email}")
        except Exception as e:
            logger.error(f"Failed to send email to {to_email}: {str(e)}")

    async def send_otp_email(self, to_email: str, otp: str, purpose: str) -> None:
        """
        Sends an OTP email without blocking the async event loop.
        """
        await asyncio.to_thread(self._send_sync_email, to_email, otp, purpose)

    def _send_sync_group_invite_email(
        self,
        to_email: str,
        member_name: str,
        admin_name: str,
        group_name: str,
        invite_token: str
    ) -> None:
        self._load_env()

        smtp_email = os.environ.get("SMTP_EMAIL")
        smtp_password = os.environ.get("SMTP_PASSWORD")

        if not smtp_email or not smtp_password:
            logger.warning(f"SMTP credentials missing. Mock Group Invite to {to_email} for group {group_name}")
            return

        try:
            msg = MIMEMultipart("alternative")
            msg["From"] = f"Mukijo <{smtp_email}>"
            msg["To"] = to_email
            msg["Subject"] = f"Invitation: {admin_name} invited you to join {group_name} on Mukijo"

            backend_url = get_backend_url()
            frontend_url = get_frontend_url()
            accept_url = f"{frontend_url}/sports/invite/{invite_token}"
            reject_url = f"{backend_url}/api/v1/sports/groups/invite/respond?token={invite_token}&action=reject"

            text_body = (
                f"Hey {member_name},\n\n"
                f"{admin_name} has invited you to join '{group_name}' on Mukijo.\n\n"
                f"Accept: {accept_url}\n"
                f"Reject: {reject_url}\n\n"
                f"Thank you,\nMukijo Team"
            )

            html_body = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #140d10; color: #f8f4f0; margin: 0; padding: 40px 20px; }}
    .container {{ max-width: 520px; margin: 0 auto; background-color: #1d1216; border-radius: 18px; border: 1px solid #332026; overflow: hidden; box-shadow: 0 14px 32px rgba(0,0,0,0.5); }}
    .top-bar {{ height: 4px; background: linear-gradient(135deg, #ff5e8a 0%, #ffc3a0 100%); background-color: #ff5e8a; }}
    .inner {{ padding: 32px; }}
    .logo-wrap {{ text-align: center; margin-bottom: 24px; }}
    .logo-badge {{ display: inline-block; width: 32px; height: 32px; line-height: 32px; border-radius: 9px; background: linear-gradient(135deg, #ff5e8a 0%, #ffc3a0 100%); background-color: #ff5e8a; color: #ffffff; font-size: 16px; font-weight: 800; vertical-align: middle; margin-right: 8px; }}
    .logo {{ font-size: 22px; font-weight: 800; color: #f8f4f0; letter-spacing: -0.5px; vertical-align: middle; }}
    .greeting {{ font-size: 20px; font-weight: 700; color: #f8f4f0; margin-bottom: 10px; }}
    .text {{ font-size: 14px; line-height: 1.6; color: #b3a4a0; margin-bottom: 24px; }}
    .group-box {{ background-color: #160e12; border-radius: 14px; padding: 18px 20px; border: 1px solid #332026; margin-bottom: 28px; }}
    .group-title {{ font-size: 17px; font-weight: 700; color: #f8f4f0; }}
    .group-sub {{ font-size: 13px; color: #b3a4a0; margin-top: 4px; }}
    .btn-wrap {{ text-align: center; margin-bottom: 24px; }}
    .btn {{ display: inline-block; padding: 12px 28px; border-radius: 9999px; font-size: 14px; font-weight: 700; text-decoration: none; margin: 4px 6px; }}
    .btn-accept {{ background-color: #ff3b72; background: linear-gradient(135deg, #ff5e8a 0%, #ffc3a0 100%); color: #ffffff !important; }}
    .btn-reject {{ background-color: #26181d; color: #f8f4f0 !important; border: 1px solid #3d2830; }}
    .footer {{ text-align: center; font-size: 12px; color: #8c7a76; margin-top: 24px; border-top: 1px solid #332026; padding-top: 16px; }}
  </style>
</head>
<body>
  <div class="container">
    <div class="top-bar"></div>
    <div class="inner">
      <div class="logo-wrap">
        <span class="logo-badge">&#9889;</span>
        <span class="logo">Mukijo</span>
      </div>
      <div class="greeting">Hey {member_name}!</div>
      <p class="text">
        <strong style="color: #f8f4f0;">{admin_name}</strong> has invited you to join <strong style="color: #ffc3a0;">{group_name}</strong> on Mukijo.
      </p>
      <div class="group-box">
        <div class="group-title">{group_name}</div>
        <div class="group-sub">Invited by: {admin_name} (Club Owner)</div>
      </div>
      <div class="btn-wrap">
        <a href="{accept_url}" class="btn btn-accept">&#10003; Accept</a>
        <a href="{reject_url}" class="btn btn-reject">&#10005; Reject</a>
      </div>
      <div class="footer">
        If you did not expect this invitation, you can safely decline or ignore this email.
      </div>
    </div>
  </div>
</body>
</html>"""

            msg.attach(MIMEText(text_body, "plain"))
            msg.attach(MIMEText(html_body, "html"))

            with smtplib.SMTP("smtp.gmail.com", 587) as server:
                server.starttls()
                server.login(smtp_email, smtp_password)
                server.send_message(msg)

            logger.info(f"Successfully sent invitation email to {to_email} for group {group_name}")
        except Exception as e:
            logger.error(f"Failed to send invite email to {to_email}: {str(e)}")

    async def send_group_invite_email(
        self,
        to_email: str,
        member_name: str,
        admin_name: str,
        group_name: str,
        invite_token: str
    ) -> None:
        """
        Sends group invitation email asynchronously without blocking.
        """
        await asyncio.to_thread(
            self._send_sync_group_invite_email,
            to_email,
            member_name,
            admin_name,
            group_name,
            invite_token
        )

    def _send_sync_password_reset_email(
        self,
        to_email: str,
        reset_url: str,
        user_name: str = "User"
    ) -> None:
        self._load_env()

        smtp_email = os.environ.get("SMTP_EMAIL")
        smtp_password = os.environ.get("SMTP_PASSWORD")

        if not smtp_email or not smtp_password:
            logger.warning(f"SMTP credentials missing. Mock Password Reset to {to_email} with url {reset_url}")
            return

        try:
            msg = MIMEMultipart("alternative")
            msg["From"] = f"Mukijo <{smtp_email}>"
            msg["To"] = to_email
            msg["Subject"] = "Reset Your Mukijo Password"

            text_body = (
                f"Hey {user_name},\n\n"
                f"We received a request to reset your password for your Mukijo account.\n\n"
                f"Reset Password: {reset_url}\n\n"
                f"This link expires in 30 minutes. If you did not request a password reset, you can safely ignore this email.\n\n"
                f"Thank you,\nMukijo Team"
            )

            html_body = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #140d10; color: #f8f4f0; margin: 0; padding: 40px 20px; }}
    .container {{ max-width: 520px; margin: 0 auto; background-color: #1d1216; border-radius: 18px; border: 1px solid #332026; overflow: hidden; box-shadow: 0 14px 32px rgba(0,0,0,0.5); }}
    .top-bar {{ height: 4px; background: linear-gradient(135deg, #ff5e8a 0%, #ffc3a0 100%); background-color: #ff5e8a; }}
    .inner {{ padding: 32px; }}
    .logo-wrap {{ text-align: center; margin-bottom: 24px; }}
    .logo-badge {{ display: inline-block; width: 32px; height: 32px; line-height: 32px; border-radius: 9px; background: linear-gradient(135deg, #ff5e8a 0%, #ffc3a0 100%); background-color: #ff5e8a; color: #ffffff; font-size: 16px; font-weight: 800; vertical-align: middle; margin-right: 8px; }}
    .logo {{ font-size: 22px; font-weight: 800; color: #f8f4f0; letter-spacing: -0.5px; vertical-align: middle; }}
    .greeting {{ font-size: 20px; font-weight: 700; color: #f8f4f0; margin-bottom: 10px; }}
    .text {{ font-size: 14px; line-height: 1.6; color: #b3a4a0; margin-bottom: 22px; }}
    .info-box {{ background-color: #160e12; border-radius: 14px; padding: 16px 20px; border: 1px solid #332026; margin-bottom: 26px; }}
    .info-title {{ font-size: 14px; font-weight: 700; color: #f8f4f0; margin-bottom: 4px; }}
    .info-sub {{ font-size: 13px; color: #b3a4a0; line-height: 1.5; }}
    .btn-wrap {{ text-align: center; margin-bottom: 24px; }}
    .btn {{ display: inline-block; padding: 13px 32px; border-radius: 9999px; font-size: 14px; font-weight: 700; text-decoration: none; background-color: #ff3b72; background: linear-gradient(135deg, #ff5e8a 0%, #ffc3a0 100%); color: #ffffff !important; }}
    .link-alt {{ font-size: 12px; color: #8c7a76; word-break: break-all; margin-top: 16px; line-height: 1.5; }}
    .footer {{ text-align: center; font-size: 12px; color: #8c7a76; margin-top: 24px; border-top: 1px solid #332026; padding-top: 16px; line-height: 1.5; }}
  </style>
</head>
<body>
  <div class="container">
    <div class="top-bar"></div>
    <div class="inner">
      <div class="logo-wrap">
        <span class="logo-badge">&#9889;</span>
        <span class="logo">Mukijo</span>
      </div>
      <div class="greeting">Hey {user_name}!</div>
      <p class="text">
        We received a request to reset the password for your <strong style="color: #f8f4f0;">Mukijo</strong> account. Click the button below to choose a new password.
      </p>
      <div class="btn-wrap">
        <a href="{reset_url}" class="btn">Reset Password</a>
      </div>
      <div class="info-box">
        <div class="info-title">Link expires in <span style="color: #ffc3a0;">30 minutes</span></div>
        <div class="info-sub">For your security, this link can only be used once to set a new password.</div>
      </div>
      <div class="link-alt">
        Button not working? Copy and paste this link into your browser:<br/>
        <a href="{reset_url}" style="color: #ff5e8a;">{reset_url}</a>
      </div>
      <div class="footer">
        If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.
      </div>
    </div>
  </div>
</body>
</html>"""

            msg.attach(MIMEText(text_body, "plain"))
            msg.attach(MIMEText(html_body, "html"))

            with smtplib.SMTP("smtp.gmail.com", 587) as server:
                server.starttls()
                server.login(smtp_email, smtp_password)
                server.send_message(msg)

            logger.info(f"Successfully sent password reset email to {to_email}")
        except Exception as e:
            logger.error(f"Failed to send password reset email to {to_email}: {str(e)}")

    async def send_password_reset_email(
        self,
        to_email: str,
        reset_url: str,
        user_name: str = "User"
    ) -> None:
        """
        Sends password reset email asynchronously without blocking.
        """
        await asyncio.to_thread(
            self._send_sync_password_reset_email,
            to_email,
            reset_url,
            user_name
        )

    def _send_sync_doctor_assignment_email(
        self,
        to_email: str,
        group_name: str,
        admin_name: str,
        register_url: str | None = None,
    ) -> None:
        self._load_env()

        smtp_email = os.environ.get("SMTP_EMAIL")
        smtp_password = os.environ.get("SMTP_PASSWORD")

        if not smtp_email or not smtp_password:
            logger.warning(f"SMTP credentials missing. Mock Doctor Assignment email to {to_email} for group {group_name}")
            return

        try:
            msg = MIMEMultipart("alternative")
            msg["From"] = f"Mukijo Medical <{smtp_email}>"
            msg["To"] = to_email
            msg["Subject"] = f"You have been invited as Club Doctor for {group_name}"

            app_url = get_frontend_url().rstrip("/")
            login_url = f"{app_url}/login"
            cta_url = register_url or login_url
            cta_label = "Register & Submit Doctor Credentials" if register_url else "Login to Medical Portal"

            html = f"""
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
                <h2 style="color: #0f172a; margin-top: 0;">Club Doctor Invitation</h2>
                <p>Hello,</p>
                <p>You have been invited as the <strong>Official Club Doctor</strong> for <strong>{group_name}</strong> by {admin_name}.</p>
                <p>Click below to register with your Medical Council credentials. Once submitted, <strong>{admin_name}</strong> will approve your account so you can conduct athlete PCMA-3 examinations.</p>
                <div style="margin: 25px 0;">
                    <a href="{cta_url}" style="background-color: #ff3b72; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">{cta_label}</a>
                </div>
                <p style="color: #64748b; font-size: 13px;">Already have a Mukijo Doctor account? <a href="{login_url}">Log in here</a> using this email address.</p>
            </div>
            """
            msg.attach(MIMEText(html, "html"))

            with smtplib.SMTP("smtp.gmail.com", 587) as server:
                server.starttls()
                server.login(smtp_email, smtp_password)
                server.send_message(msg)

            logger.info(f"Successfully sent doctor assignment email to {to_email}")
        except Exception as e:
            logger.error(f"Failed to send doctor assignment email to {to_email}: {str(e)}")

    async def send_doctor_assignment_email(
        self,
        to_email: str,
        group_name: str,
        admin_name: str,
        register_url: str | None = None,
    ) -> None:
        """
        Sends doctor assignment/invitation notification email asynchronously without blocking.
        """
        await asyncio.to_thread(
            self._send_sync_doctor_assignment_email,
            to_email,
            group_name,
            admin_name,
            register_url,
        )



