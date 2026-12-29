"""Server-side PDF generator with embedded QR code for Mukijo Digital PCMA certificates."""
import base64
import io
from datetime import datetime
from reportlab.graphics import renderPDF
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas


def _fmt_date(val) -> str:
    if not val:
        return "N/A"
    if isinstance(val, datetime):
        return val.strftime("%d %b %Y")
    try:
        dt = datetime.fromisoformat(str(val).replace("Z", "+00:00"))
        return dt.strftime("%d %b %Y")
    except Exception:
        return str(val)[:10]


def _draw_wrapped(
    c: canvas.Canvas,
    text: str,
    x: float,
    y: float,
    max_width: float,
    font: str = "Helvetica",
    size: float = 10,
    leading: float = 14,
) -> float:
    c.setFont(font, size)
    lines = simpleSplit(text, font, size, max_width)
    for line in lines:
        c.drawString(x, y, line)
        y -= leading
    return y


def _summarize_clinical(clinical_sections: dict) -> str:
    if not isinstance(clinical_sections, dict) or not clinical_sections:
        return "Normal"
    abnormal = []
    ecg_status = (clinical_sections.get("ecg") or {}).get("status")
    echo_status = (clinical_sections.get("echo") or {}).get("status")
    for key, val in clinical_sections.items():
        if isinstance(val, dict) and val.get("status") == "Abnormal":
            note = f" ({val['notes']})" if val.get("notes") else ""
            abnormal.append(f"{key.upper()}: Abnormal{note}")
    parts = []
    if abnormal:
        parts.extend(abnormal)
    else:
        parts.append("Clinical Systems: Normal")
    if ecg_status:
        parts.append(f"ECG: {ecg_status}")
    if echo_status:
        parts.append(f"Echo: {echo_status}")
    return " | ".join(parts)


def _draw_sig_image(c: canvas.Canvas, data_url: str, x: float, y: float, max_w: float, max_h: float) -> bool:
    if not data_url.startswith("data:image/") or "," not in data_url:
        return False
    try:
        raw_img = base64.b64decode(data_url.split(",", 1)[1])
        img = ImageReader(io.BytesIO(raw_img))
        c.drawImage(img, x, y, width=max_w, height=max_h, preserveAspectRatio=True, mask="auto")
        return True
    except Exception:
        return False


def generate_pcma_certificate_pdf(exam: dict, verify_url: str) -> bytes:
    """Render a signed Mukijo PCMA Medical Certificate of Fitness PDF with embedded QR."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    width, height = A4
    margin_x = 50
    content_w = width - (margin_x * 2)

    cert = exam.get("certificate") or {}
    assessment = exam.get("assessment") or {}
    vitals = assessment.get("vitals") or {}
    guardian = exam.get("guardian") or {}

    cert_number = cert.get("certificate_number") or "N/A"
    issue_date = _fmt_date(cert.get("issued_at"))
    expiry_date = _fmt_date(cert.get("expires_at"))
    exam_date = _fmt_date(assessment.get("assessed_at") or cert.get("issued_at"))

    player_name = str(exam.get("player_name") or "Athlete")
    player_dob = str(exam.get("player_dob") or "N/A")
    club_name = str(exam.get("club_name") or "Mukijo Sports Club")

    outcome = assessment.get("outcome") or cert.get("outcome") or "Fit"
    is_conditional = outcome == "Fit with restrictions"
    restrictions = (assessment.get("restrictions") or cert.get("restrictions") or "").strip() or "None"
    doctor_notes = (assessment.get("doctor_notes") or "").strip() or "None"

    # Outer border frame
    c.setStrokeColor(colors.HexColor("#ff3b72"))
    c.setLineWidth(2.5)
    c.roundRect(26, 26, width - 52, height - 52, 12, stroke=1, fill=0)

    # Top Header Band
    c.setFillColor(colors.HexColor("#1d1216"))
    c.roundRect(36, height - 102, width - 72, 58, 8, stroke=0, fill=1)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 16)
    c.drawCentredString(width / 2, height - 78, "MUKIJO — PCMA Medical Certificate of Fitness")

    # Date / Certificate ID / Valid Until row
    y = height - 126
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(margin_x, y, f"Date: {issue_date}")
    c.drawCentredString(width / 2, y, f"Certificate ID: {cert_number}")
    c.drawRightString(width - margin_x, y, f"Valid Until: {expiry_date}")

    y -= 14
    c.setStrokeColor(colors.HexColor("#e5e7eb"))
    c.setLineWidth(1)
    c.line(margin_x, y, width - margin_x, y)

    # Certification Statement
    y -= 24
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 10.5)
    c.drawString(margin_x, y, "To Whom It May Concern,")

    y -= 20
    c.setFillColor(colors.HexColor("#1f2937"))
    y = _draw_wrapped(
        c,
        f"I hereby certify that I have examined {player_name} (DOB: {player_dob}, Club: {club_name}) on {exam_date}.",
        margin_x,
        y,
        content_w,
        font="Helvetica",
        size=10,
        leading=14,
    )
    y -= 4
    clearance_phrase = "Fit with Restrictions" if is_conditional else "Fit"
    y = _draw_wrapped(
        c,
        f"Based on the athlete's PCMA medical questionnaire and physical examination, the athlete is medically {clearance_phrase} to participate in sports activities.",
        margin_x,
        y,
        content_w,
        font="Helvetica",
        size=10,
        leading=14,
    )

    # Medical Examination Findings (1-8)
    y -= 14
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 11)
    c.drawString(margin_x, y, "Medical Examination Findings:")
    y -= 18

    height_val = f"{vitals['height_cm']} cm" if vitals.get("height_cm") is not None else "N/A"
    weight_val = f"{vitals['weight_kg']} kg" if vitals.get("weight_kg") is not None else "N/A"
    bp_sys = vitals.get("bp_systolic")
    bp_dia = vitals.get("bp_diastolic")
    bp_val = f"{bp_sys}/{bp_dia} mmHg" if bp_sys and bp_dia else "N/A"
    hr_val = f"{vitals['heart_rate_bpm']} bpm" if vitals.get("heart_rate_bpm") else "N/A"
    clinical_val = _summarize_clinical(assessment.get("clinical_sections") or {})
    final_status = "FIT WITH RESTRICTIONS" if is_conditional else "FIT"

    findings = [
        ("1. Height:", height_val),
        ("2. Weight:", weight_val),
        ("3. Blood Pressure:", bp_val),
        ("4. Heart Rate:", hr_val),
        ("5. Clinical Check & ECG/Echo:", clinical_val),
        ("6. Doctor Notes:", doctor_notes),
        ("7. Play Restrictions (if any):", restrictions),
        ("8. Final Clearance Status:", final_status),
    ]

    for label, value in findings:
        c.setFont("Helvetica-Bold", 9.5)
        c.setFillColor(colors.HexColor("#111827"))
        c.drawString(margin_x, y, label)

        value_x = margin_x + 158
        if label.startswith("8."):
            badge_bg = colors.HexColor("#fef3c7") if is_conditional else colors.HexColor("#d1fae5")
            badge_fg = colors.HexColor("#92400e") if is_conditional else colors.HexColor("#065f46")
            c.setFillColor(badge_bg)
            pill_w = 148 if is_conditional else 52
            c.roundRect(value_x - 4, y - 4, pill_w, 16, 4, stroke=0, fill=1)
            c.setFillColor(badge_fg)
            c.setFont("Helvetica-Bold", 9.5)
            c.drawString(value_x + 2, y, value)
            y -= 20
        else:
            c.setFillColor(colors.HexColor("#374151"))
            y = _draw_wrapped(
                c,
                str(value),
                value_x,
                y,
                width - margin_x - value_x,
                font="Helvetica",
                size=9.5,
                leading=13,
            )
            y -= 5

    # Doctor Signature + QR Code Row
    y -= 8
    c.setStrokeColor(colors.HexColor("#e5e7eb"))
    c.line(margin_x, y, width - margin_x, y)

    doc_name = str(assessment.get("doctor_name") or "Examining Physician")
    doc_display = doc_name if doc_name.lower().startswith("dr.") else f"Dr. {doc_name}"
    reg_no = assessment.get("doctor_medical_council_id") or "Verified Medical Council ID"
    clinic_name = assessment.get("doctor_clinic_name") or "Authorized Sports Clinic"

    sig_top = y - 16
    sig_drawn = _draw_sig_image(c, str(assessment.get("signature_data_url") or ""), margin_x, sig_top - 44, 170, 46)
    if not sig_drawn:
        c.setFillColor(colors.HexColor("#111827"))
        c.setFont("Helvetica-Oblique", 12)
        c.drawString(margin_x, sig_top - 24, f"/s/ {doc_display}")

    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(margin_x, sig_top - 60, doc_display)
    c.setFillColor(colors.HexColor("#4b5563"))
    c.setFont("Helvetica", 9)
    c.drawString(margin_x, sig_top - 74, f"Reg. No: {reg_no} | {clinic_name}")

    # Real QR Code on right
    qr_widget = qr.QrCodeWidget(verify_url)
    bounds = qr_widget.getBounds()
    qr_w = bounds[2] - bounds[0]
    qr_h = bounds[3] - bounds[1]
    qr_size = 76
    d = Drawing(qr_size, qr_size, transform=[qr_size / qr_w, 0, 0, qr_size / qr_h, 0, 0])
    d.add(qr_widget)
    renderPDF.draw(d, c, width - margin_x - qr_size, sig_top - 74)

    # Declaration by Athlete / Parent
    decl_y = sig_top - 98
    c.setStrokeColor(colors.HexColor("#e5e7eb"))
    c.line(margin_x, decl_y, width - margin_x, decl_y)

    decl_y -= 18
    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 10)
    c.drawString(margin_x, decl_y, "Declaration by Athlete / Parent (if under 18)")

    signer_name = (
        f"{guardian.get('name')} ({guardian.get('relation') or 'Parent/Guardian'})"
        if exam.get("is_minor") and guardian.get("name")
        else player_name
    )
    decl_y -= 16
    c.setFillColor(colors.HexColor("#374151"))
    decl_y = _draw_wrapped(
        c,
        f"I, {signer_name}, declare that all medical information provided in my PCMA form is true and accurate.",
        margin_x,
        decl_y,
        content_w,
        font="Helvetica",
        size=9.5,
        leading=13,
    )

    decl_sig_y = decl_y - 36
    guardian_sig_drawn = False
    if exam.get("is_minor") and guardian.get("signature"):
        guardian_sig_drawn = _draw_sig_image(c, str(guardian.get("signature")), margin_x, decl_sig_y, 160, 38)
    if not guardian_sig_drawn:
        c.setFillColor(colors.HexColor("#111827"))
        c.setFont("Helvetica-Oblique", 11)
        c.drawString(margin_x, decl_sig_y + 12, f"/s/ {signer_name}")

    c.setFillColor(colors.HexColor("#111827"))
    c.setFont("Helvetica-Bold", 9.5)
    c.drawString(margin_x, decl_sig_y - 12, signer_name)

    # Bottom QR Verification Footer
    c.setStrokeColor(colors.HexColor("#e5e7eb"))
    c.line(margin_x, 68, width - margin_x, 68)
    c.setFillColor(colors.HexColor("#4b5563"))
    c.setFont("Helvetica", 8)
    c.drawString(
        margin_x,
        50,
        f"QR Verification: Scan QR or check at /verify-certificate/{cert_number} (shows validity status only; medical details remain private).",
    )

    c.showPage()
    c.save()
    return buf.getvalue()
