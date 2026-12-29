"""Official 28-question AIFF PCMA-3 (Annexure I) pre-exam questionnaire definitions."""

PCMA_3_QUESTIONS: list[dict] = [
    # Section 1: Personal Cardiac & Cardiovascular History (Q1 - Q7)
    {"id": "q1", "number": 1, "section": "Cardiac & Cardiovascular History", "text": "Have you ever passed out or fainted during or immediately after exercise?"},
    {"id": "q2", "number": 2, "section": "Cardiac & Cardiovascular History", "text": "Have you ever had chest pain, pressure, tightness, or discomfort during exercise?"},
    {"id": "q3", "number": 3, "section": "Cardiac & Cardiovascular History", "text": "Do you get disproportionately short of breath or tired more quickly than teammates during exercise?"},
    {"id": "q4", "number": 4, "section": "Cardiac & Cardiovascular History", "text": "Have you ever noticed racing, skipping, or irregular heartbeats (palpitations) during or after activity?"},
    {"id": "q5", "number": 5, "section": "Cardiac & Cardiovascular History", "text": "Has a doctor ever told you that you have high blood pressure, high cholesterol, or a heart murmur?"},
    {"id": "q6", "number": 6, "section": "Cardiac & Cardiovascular History", "text": "Has a doctor ever ordered cardiac tests (ECG, Echocardiogram, Holter, or stress test) for you?"},
    {"id": "q7", "number": 7, "section": "Cardiac & Cardiovascular History", "text": "Has a doctor ever restricted or disqualified you from sports participation due to a heart condition?"},

    # Section 2: Family & Sudden Cardiac History (Q8 - Q12)
    {"id": "q8", "number": 8, "section": "Family History", "text": "Has any biological family member died suddenly and unexpectedly before age 50 (including drowning or unexplained car crash)?"},
    {"id": "q9", "number": 9, "section": "Family History", "text": "Does anyone in your family have an inherited heart condition (hypertrophic cardiomyopathy, Marfan syndrome, Long QT, Brugada, ARVC)?"},
    {"id": "q10", "number": 10, "section": "Family History", "text": "Has any family member experienced unexplained fainting, seizures, or required a pacemaker/ICD before age 50?"},
    {"id": "q11", "number": 11, "section": "Family History", "text": "Does your family have a history of early heart disease, stroke, or diabetes?"},
    {"id": "q12", "number": 12, "section": "Family History", "text": "Is there any known inherited blood disorder (such as sickle cell trait or clotting disorder) in your family?"},

    # Section 3: Respiratory, Systemic & General Health (Q13 - Q18)
    {"id": "q13", "number": 13, "section": "Respiratory & General Medical", "text": "Do you have asthma, wheezing, chronic cough, or exercise-induced breathing difficulty?"},
    {"id": "q14", "number": 14, "section": "Respiratory & General Medical", "text": "Have you ever suffered heat exhaustion, heatstroke, or severe cramping during training or matches?"},
    {"id": "q15", "number": 15, "section": "Respiratory & General Medical", "text": "Have you had viral myocarditis, rheumatic fever, dengue, COVID-19 with persistent symptoms, or mononucleosis in the last 6 months?"},
    {"id": "q16", "number": 16, "section": "Respiratory & General Medical", "text": "Do you have diabetes, thyroid disease, epilepsy/seizures, or kidney/liver conditions?"},
    {"id": "q17", "number": 17, "section": "Respiratory & General Medical", "text": "Are you missing any paired organ (eye, kidney, testicle) or have an enlarged spleen?"},
    {"id": "q18", "number": 18, "section": "Respiratory & General Medical", "text": "Have you had any unexplained significant weight loss, chronic fatigue, or recurring dizziness?"},

    # Section 4: Neurological & Musculoskeletal History (Q19 - Q24)
    {"id": "q19", "number": 19, "section": "Neurological & Musculoskeletal", "text": "Have you ever had a concussion, head injury, or been knocked unconscious during sports or daily life?"},
    {"id": "q20", "number": 20, "section": "Neurological & Musculoskeletal", "text": "Have you ever experienced neck pain, numbness, tingling, or burning down your arms or legs after an impact?"},
    {"id": "q21", "number": 21, "section": "Neurological & Musculoskeletal", "text": "Have you had a bone fracture, ligament tear (ACL/MCL), or joint dislocation in the past 2 years?"},
    {"id": "q22", "number": 22, "section": "Neurological & Musculoskeletal", "text": "Do you currently have persistent pain, swelling, or instability in your knee, ankle, shoulder, hip, or back?"},
    {"id": "q23", "number": 23, "section": "Neurological & Musculoskeletal", "text": "Have you ever undergone orthopedic or any major surgery requiring anesthesia?"},
    {"id": "q24", "number": 24, "section": "Neurological & Musculoskeletal", "text": "Do you use braces, orthotics, corrective lenses/contacts, or protective sports equipment for medical reasons?"},

    # Section 5: Medications, Allergies & Lifestyle (Q25 - Q28)
    {"id": "q25", "number": 25, "section": "Medications, Allergies & Vision", "text": "Are you currently taking any prescription medications, inhalers, steroids, or over-the-counter supplements regularly?"},
    {"id": "q26", "number": 26, "section": "Medications, Allergies & Vision", "text": "Do you have severe allergies (anaphylaxis, medications, insect stings, foods) requiring an epinephrine auto-injector?"},
    {"id": "q27", "number": 27, "section": "Medications, Allergies & Vision", "text": "Do you have any vision impairment, double vision, or hearing loss that is uncorrected?"},
    {"id": "q28", "number": 28, "section": "Medications, Allergies & Vision", "text": "Is there any other medical concern, mental health stress, or prior hospitalization you wish to disclose to the examining physician?"},
]

PCMA_3_QUESTION_IDS: set[str] = {q["id"] for q in PCMA_3_QUESTIONS}
