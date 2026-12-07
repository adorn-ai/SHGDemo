"""
Builds test fixtures for the paper-form upload feature: fills the blank
forms in public/ with FICTITIOUS applicant data in a handwriting-style
font, then renders every page as a greyscale, JPEG-compressed image (a
rough stand-in for a scanned form), plus a scanned-style PDF of the
same pages. Ground truth for each fixture is written alongside as JSON.

Requires PyMuPDF:  pip install pymupdf
Usage:  python scripts/form-extraction-tests/make_fixtures.py <out_dir> [font.ttf]
"""
import json
import os
import sys

import pymupdf as fitz

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "scripts", "form-extraction-tests", "fixtures")
FONT = sys.argv[2] if len(sys.argv) > 2 else r"C:\Windows\Fonts\Inkfree.ttf"
INK = (0.05, 0.1, 0.45)  # blue-black pen
PX = 72 / 60  # the scanned forms' coordinates below were measured on 60-dpi renders


def write(page, x, y, text, size=10):
    page.insert_text((x, y), text, fontsize=size, fontname="hand", fontfile=FONT, color=INK)


def tick(page, x, y, size=11):
    write(page, x, y, "X", size)


def anchor(page, label, nth=0):
    hits = page.search_for(label)
    if len(hits) <= nth:
        raise SystemExit(f"label not found on page {page.number + 1}: {label!r}")
    return hits[nth]


def after(page, label, text, dx=6, nth=0, size=10):
    r = anchor(page, label, nth)
    write(page, r.x1 + dx, r.y1 - 1.5, text, size)


def box_after(page, label, nth=0, dx=4):
    r = anchor(page, label, nth)
    tick(page, r.x1 + dx, r.y1 - 0.5)


def form_fields(doc):
    out = []
    for page in doc:
        for w in page.widgets():
            v = w.field_value
            if w.field_type == fitz.PDF_WIDGET_TYPE_CHECKBOX:
                v = "checked" if v not in (False, "Off", "", None) else ""
            if v:
                out.append({"page": page.number + 1, "name": w.field_name, "value": str(v)})
    return out


def render(doc, name, truth):
    os.makedirs(OUT, exist_ok=True)
    fields = form_fields(doc)
    scanned = fitz.open()
    paths = []
    for i, page in enumerate(doc):
        # Same width the browser renders pages at (formUpload.ts PAGE_WIDTH_PX)
        pix = page.get_pixmap(matrix=fitz.Matrix(1400 / page.rect.width, 1400 / page.rect.width), colorspace=fitz.csGRAY)
        p = os.path.join(OUT, f"{name}-page-{i + 1}.jpg")
        pix.save(p, jpg_quality=60)
        paths.append(os.path.basename(p))
        img_page = scanned.new_page(width=page.rect.width, height=page.rect.height)
        img_page.insert_image(img_page.rect, filename=p)
    scanned.save(os.path.join(OUT, f"{name}.pdf"))
    with open(os.path.join(OUT, f"{name}.truth.json"), "w", encoding="utf-8") as fh:
        json.dump({"pages": paths, "formFields": fields, **truth}, fh, indent=2)
    print("wrote", name, len(paths), "pages")


# ------------------------------------------------------------------ loan
LOAN_TRUTH = {
        "fullName": "Peter Kamau Njoroge", "nationalId": "28456712", "maritalStatus": "Married",
        "dateOfBirth": "1986-04-14", "phoneNumber": "0722481930", "emailAddress": "peter.njoroge@example.com",
        "physicalAddress": "P.O. Box 1452 Thome", "areaOfResidence": "Thome", "town": "Nairobi", "estateVillage": "Thome 5",
        "residenceType": "Rented", "monthlyRent": "18000",
        "employmentOrBusiness": "Kamau Hardware", "employerAddress": "Kiambu Road", "employerPhone": "0733112244",
        "position": "Proprietor", "periodInEmployment": "6 years", "cityTown": "Nairobi", "county": "Nairobi",
        "employerEmail": "kamauhardware@example.com",
        "incomeDescription1": "Hardware sales", "incomeAmount1": "85000",
        "incomeDescription2": "Rental house", "incomeAmount2": "20000",
        "amountRequested": "300000", "amountInWords": "Three hundred thousand",
        "repayableMonths": "24", "loanPurpose1": "Restock hardware shop", "loanPurpose2": "Buy delivery cart",
        "otherDebt1": "Equity bank loan", "otherDebtAmount1": "45000",
        "selfGuaranteedAmount": "100000", "selfGuaranteedAmountWords": "One hundred thousand",
        "totalGuarantorAmountWords": "Two hundred thousand",
        "witnessName": "Lucy Wairimu", "witnessMemberNo": "SG0412", "witnessPhone": "0711223344", "witnessRelationship": "Sister",
        "loanProducts": ["Business Loan"],
        "guarantors": [
            {"membershipNo": "SG0218", "name": "John Mwangi Kariuki", "phone": "0721334455", "idNumber": "23415678",
             "groupName": "St Gabriel SHG", "amountOffered": "120000", "amountOfferedWords": "One hundred and twenty thousand"},
            {"membershipNo": "SG0330", "name": "Mary Atieno Odhiambo", "phone": "0712998877", "idNumber": "30124589",
             "groupName": "St Gabriel SHG", "amountOffered": "80000", "amountOfferedWords": "Eighty thousand"},
        ],
}


def loan():
    """Printed blank form, filled in by hand, then scanned."""
    doc = fitz.open(os.path.join(ROOT, "public", "Loan-Application-Form-Digitized.pdf"))
    for page in doc:  # a printed copy has no live form fields
        for w in list(page.widgets()):
            page.delete_widget(w)
    p1, p2, p3 = doc[0], doc[1], doc[2]
    t = LOAN_TRUTH
    after(p1, "Name of Applicant:", t["fullName"], nth=0)
    after(p1, "National ID/Passport No:", t["nationalId"])
    box_after(p1, "Married")
    after(p1, "Date of Birth:", "14/04/1986")
    after(p1, "Phone No:", "0722 481 930")
    after(p1, "Physical Address:", t["physicalAddress"])
    after(p1, "Area of Residence:", t["areaOfResidence"])
    after(p1, "Town:", t["town"])
    after(p1, "Estate/village:", t["estateVillage"])
    box_after(p1, "Rented")
    after(p1, "Monthly payment if rented:", "18,000")
    after(p1, "Email Address:", t["emailAddress"])
    after(p1, "Employment/ Business:", t["employmentOrBusiness"])
    write(p1, 425, 461, t["employerAddress"])
    after(p1, "Position:", t["position"])
    r = anchor(p1, "Employment/Business"); write(p1, r.x1 + 4, r.y1 - 1.5, t["periodInEmployment"])
    after(p1, "City/Town", t["cityTown"], dx=40)
    after(p1, "County:", t["county"])
    r = anchor(p1, "Phone:"); write(p1, r.x1 + 40, r.y1 - 1.5, t["employerPhone"])
    r = anchor(p1, "Email:"); write(p1, r.x1 + 40, r.y1 - 1.5, t["employerEmail"])
    # average monthly income rows
    ones = anchor(p1, "Description")
    write(p1, ones.x1 + 30, ones.y1 - 1.5, t["incomeDescription1"]); write(p1, 445, ones.y1 - 1.5, "85,000")
    write(p1, ones.x1 + 30, ones.y1 + 15, t["incomeDescription2"]); write(p1, 445, ones.y1 + 15, "20,000")
    tick(p1, 338, 635)  # Business Loan box
    r = anchor(p1, "Purpose of the Loan:"); write(p1, r.x1 + 40, r.y1 - 1.5, t["loanPurpose1"]); write(p1, r.x1 + 40, r.y1 + 12, t["loanPurpose2"])
    after(p1, "Figures, Kshs:", "300,000", dx=20)
    after(p1, "words", t["amountInWords"], dx=12)
    after(p1, "Repayable in", "24", dx=20)
    r = anchor(p1, "OTHER  LOANS/DEBTS/OBLIGATIONS") if p1.search_for("OTHER  LOANS/DEBTS/OBLIGATIONS") else anchor(p1, "OTHER LOANS")
    write(p1, 60, r.y1 + 25, t["otherDebt1"]); write(p1, 445, r.y1 + 25, "45,000")
    # page 2: witness
    after(p2, "Name:", t["witnessName"], nth=1)
    r = anchor(p2, "applicable):"); write(p2, r.x1 + 20, r.y0 - 4, t["witnessMemberNo"])
    r = anchor(p2, "Phone Number") if p2.search_for("Phone Number") else anchor(p2, "Phone")
    write(p2, 120, r.y1 - 6, t["witnessPhone"])
    after(p2, "Relationship", t["witnessRelationship"], dx=30)
    # page 3: guarantors
    after(p3, "Self- guaranteed amount Kshs :", "100,000")
    after(p3, "Amount in Words :", t["selfGuaranteedAmountWords"], nth=0)
    after(p3, "Amount in Words :", t["totalGuarantorAmountWords"], nth=1)
    # Guarantor rows sit directly above each printed "Amount offered in words" line.
    words_lines = p3.search_for("Amount offered in words")
    cols = [32, 76, 204, 272, 333, 432]  # M No, Name, Cell Phone, Id No, Group, Amount Offered
    for g, w in zip(t["guarantors"], words_lines):
        y = w.y0 - 7
        for x, v in zip(cols, [g["membershipNo"], g["name"], g["phone"], g["idNumber"], g["groupName"], f'{int(g["amountOffered"]):,}']):
            write(p3, x, y, v, 7.5)
        write(p3, w.x1 + 8, w.y1 - 1, g["amountOfferedWords"], 8)
    render(doc, "loan", t)


def loan_typed():
    """The downloadable fillable PDF, typed into on a computer and uploaded as-is."""
    doc = fitz.open(os.path.join(ROOT, "public", "Loan-Application-Form-Digitized.pdf"))
    t = LOAN_TRUTH
    g1, g2 = t["guarantors"]
    values = {
        "Text5": t["fullName"], "National IDPassport No": t["nationalId"], "Date of Birth": "14/04/1986",
        "Phone No": "0722481930", "Physical Address": t["physicalAddress"], "Area of Residence": t["areaOfResidence"],
        "Town": t["town"], "Estatevillage": t["estateVillage"], "Monthly payment if rented": "18000",
        "Email Address": t["emailAddress"], "Text6": t["employmentOrBusiness"], "Text7": t["employerAddress"],
        "EmployerBusiness Phone": t["employerPhone"], "Position": t["position"], "EmploymentBusiness": t["periodInEmployment"],
        "CityTown": t["cityTown"], "County": t["county"], "EmployerBusiness Email": t["employerEmail"],
        "Text1": t["incomeDescription1"], "Text8": "85,000", "2": t["incomeDescription2"], "2_2": "20,000",
        "Purpose of the Loan 1": t["loanPurpose1"], "2_3": t["loanPurpose2"],
        "Amount Requested in": "300,000", "Amount in": t["amountInWords"], "Text9": "24",
        "1": t["otherDebt1"], "1_2": "45,000",
        "Name": t["witnessName"], "Member number Where applicable": t["witnessMemberNo"],
        "Phone Number": t["witnessPhone"], "Relationship": t["witnessRelationship"],
        "Self guaranteed amount Kshs": "100,000", "Amount in Words": t["selfGuaranteedAmountWords"],
        "Amount in Words_2": t["totalGuarantorAmountWords"],
        "M NoRow1": g1["membershipNo"], "Name in FullRow1": g1["name"], "Cell Phone NoRow1": g1["phone"],
        "Id NoRow1": g1["idNumber"], "Selfhelp Group NameRow1": g1["groupName"], "Amount OfferedRow1": "120,000",
        "Text10": g1["amountOfferedWords"],
        "Text11": g2["membershipNo"], "Text12": g2["name"], "Text13": g2["phone"], "Text14": g2["idNumber"],
        "Text15": g2["groupName"], "Text16": "80,000", "Text18": g2["amountOfferedWords"],
    }
    checks = {"Check Box36", "Check Box35", "Business  Loan", "Check Box2"}  # Married, Rented, Business Loan
    seen = set()
    for page in doc:
        for w in page.widgets():
            if w.field_name in values and w.field_type == fitz.PDF_WIDGET_TYPE_TEXT:
                w.field_value = values[w.field_name]; w.update(); seen.add(w.field_name)
            elif w.field_name in checks and w.field_type == fitz.PDF_WIDGET_TYPE_CHECKBOX:
                w.field_value = w.on_state(); w.update(); seen.add(w.field_name)
    missing = (set(values) | checks) - seen
    if missing:
        raise SystemExit(f"fillable fields not found: {sorted(missing)}")
    render(doc, "loan-typed", t)


# ---------------------------------------------------------------- adult
def adult():
    doc = fitz.open(os.path.join(ROOT, "public", "New Member Application Form.pdf"))
    p1, p2 = doc[0], doc[1]
    t = {
        "honorific": "Mrs", "fullName": "Grace Wanjiku Mwangi", "nationalId": "31245678", "gender": "Female",
        "maritalStatus": "Married", "dateOfBirth": "1990-03-12", "phone": "0712345678",
        "currentAddress": "P.O. Box 220 Ruaraka", "areaOfResidence": "Thome", "town": "Nairobi", "county": "Nairobi",
        "nationality": "Kenyan", "estateVillage": "Thome 3", "religion": "Catholic",
        "employerOrBusiness": "Wanjiku Tailoring", "employerAddress": "Roysambu Market", "periodInEmployment": "4 years",
        "monthlyIncomeBand": "50000-150000", "incomePhone": "0712345678", "incomeEmail": "grace.wanjiku@example.com",
        "incomeCityTown": "Nairobi", "incomeCounty": "Nairobi", "witnessName": "Anne Njeri",
    }
    W = lambda pg, x, y, s, size=9: write(pg, x, y, s, size)
    W(p1, 310, 388, "Mrs Grace Wanjiku Mwangi")
    W(p1, 216, 401, "31245678")
    W(p1, 413, 405, "X", 11)                 # Female box
    W(p1, 199, 422, "X", 11)                 # Married box
    W(p1, 164, 437, "12/03/1990")
    W(p1, 399, 437, "0712 345 678")
    W(p1, 196, 453, "P.O. Box 220 Ruaraka")
    W(p1, 186, 466, "Thome"); W(p1, 322, 466, "Nairobi"); W(p1, 419, 466, "Nairobi")
    W(p1, 170, 479, "Kenyan")
    W(p1, 170, 494, "Thome 3")
    W(p1, 177, 509, "X", 11)                 # Catholic
    W(p1, 216, 536, "Wanjiku Tailoring")
    W(p1, 222, 549, "Roysambu Market"); W(p1, 386, 579, "4 years")
    W(p1, 209, 605, "X", 11)                 # 50,000 - 150,000 band
    W(p1, 144, 646, "0712345678"); W(p1, 314, 646, "grace.wanjiku@example.com", 8)
    W(p1, 164, 660, "Nairobi"); W(p1, 314, 660, "Nairobi")
    W(p2, 124, 505, "Anne Njeri", 8)
    render(doc, "adult", t)


# ---------------------------------------------------------------- minor
def minor():
    doc = fitz.open(os.path.join(ROOT, "public", "New Minor Savings Application Form.pdf"))
    p1 = doc[0]
    t = {
        "childFirstName": "Brian", "childMiddleName": "Otieno", "childLastName": "Ouma", "dateOfBirth": "2015-08-21",
        "guardianName": "Jane Achieng Ouma", "guardianShgNo": "SG0567", "guardianIdNo": "27894561",
        "guardianPhone": "0798765432", "currentAddress": "Garden Estate, Nairobi", "witnessName": "Paul Kiprono",
    }
    W = lambda x, y, s, size=7.5: write(p1, x, y, s, size)
    W(162, 368, "Brian Otieno Ouma", 8.5)
    W(118, 377, "21/08/2015")
    W(146, 385.5, "Jane Achieng Ouma")
    W(190, 395, "SG0567"); W(445, 395, "27894561")
    W(118, 404, "0798 765 432")
    W(118, 412, "Garden Estate, Nairobi")
    W(157, 538, "Paul Kiprono", 8)
    render(doc, "minor", t)


# ------------------------------------------------------------ corporate
def corporate():
    doc = fitz.open(os.path.join(ROOT, "public", "New Corporate Application Form.pdf"))
    p1 = doc[0]
    t = {
        "registeredGroupName": "St Jude Women Group", "dateOfRegistration": "2019-02-05", "totalMembers": "32",
        "menCount": "8", "womenCount": "24", "shgMembers": "20", "nonShgMembers": "12",
        "signatories": [
            {"role": "Chairperson", "name": "Margaret Wambui", "contact": "0722001122"},
            {"role": "Secretary", "name": "Esther Chebet", "contact": "0733445566"},
            {"role": "Treasurer", "name": "Joseph Mutua", "contact": "0700998877"},
            {"role": "Parish Priest", "name": "Fr Eliud Mumo", "contact": "0711000222"},
        ],
    }
    W = lambda x, y, s, size=9: write(p1, x * PX, y * PX, s, size)
    W(180, 362, "St Jude Women Group")
    W(168, 370, "05/02/2019", 8)
    W(160, 378, "32", 8); W(275, 378, "8", 8); W(350, 378, "24", 8)
    W(170, 386, "20", 8); W(345, 386, "12", 8)
    y = 420
    for s in t["signatories"]:
        W(150, y, s["name"], 7); W(352, y, s["contact"], 7)
        y += 8
    render(doc, "corporate", t)


if __name__ == "__main__":
    fitz.TOOLS.set_small_glyph_heights(True)
    loan(); loan_typed(); adult(); minor(); corporate()
