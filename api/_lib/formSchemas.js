// Field definitions for the "upload a filled paper form" feature, one per
// form type. Each definition drives BOTH the extraction prompt (what to
// look for and how it's labelled on the paper form) AND the clean-up of
// whatever the model returns (normalizeExtraction below), so the two can
// never drift apart. Keys match the online forms' formData keys exactly,
// which is what lets the result pre-fill the online form directly.
//
// Pure module: no network, no env - covered by scripts/test-form-extraction.mjs.

const MARITAL = ['Married', 'Single', 'Widow', 'Others'];
const HONORIFICS = ['Mr', 'Mrs', 'Miss', 'Dr', 'Prof', 'Rev', 'Sr'];
export const LOAN_PRODUCTS = ['Development Loan', 'Business Loan', 'AgriBusiness Loan', 'Education Loan', 'Emergency Loan', 'Church Loan'];

// type: text | date | phone | id | email | amount | int | enum
const f = (key, label, type = 'text', options) => ({ key, label, type, options });

export const FORM_TYPES = {
  loan: {
    title: 'Loan Application and Agreement Form',
    folder: 'loan_applications',
    fields: [
      f('fullName', 'Name of Applicant'),
      f('nationalId', 'National ID/Passport No', 'id'),
      f('maritalStatus', 'Marital Status (ticked box)', 'enum', MARITAL),
      f('dateOfBirth', 'Date of Birth', 'date'),
      f('phoneNumber', 'Phone No (applicant)', 'phone'),
      f('emailAddress', 'Email Address', 'email'),
      f('physicalAddress', 'Physical Address'),
      f('areaOfResidence', 'Area of Residence'),
      f('town', 'Town'),
      f('estateVillage', 'Estate/village'),
      f('residenceType', 'Residence (ticked box)', 'enum', ['Owned', 'Rented']),
      f('monthlyRent', 'Monthly payment if rented', 'amount'),
      f('employmentOrBusiness', 'Sources of Income - Employment/Business'),
      f('employerAddress', 'Employer/Business Address'),
      f('employerPhone', 'Employer/Business Phone', 'phone'),
      f('position', 'Position'),
      f('periodInEmployment', 'Period in Current Employment/Business'),
      f('cityTown', 'City/Town (sources of income section)'),
      f('county', 'County (sources of income section)'),
      f('employerEmail', 'Employer/Business Email', 'email'),
      f('incomeDescription1', 'Average Monthly Income - Description 1'),
      f('incomeAmount1', 'Average Monthly Income - Amount 1', 'amount'),
      f('incomeDescription2', 'Average Monthly Income - Description 2'),
      f('incomeAmount2', 'Average Monthly Income - Amount 2', 'amount'),
      f('incomeDescription3', 'Average Monthly Income - Description 3'),
      f('incomeAmount3', 'Average Monthly Income - Amount 3', 'amount'),
      f('amountRequested', 'Amount Requested in Figures, Kshs', 'amount'),
      f('amountInWords', 'Amount in words (loan requested)'),
      f('repayableMonths', 'Repayable in ... Monthly Instalments (number of months)', 'int'),
      f('loanPurpose1', 'Purpose of the Loan - line 1'),
      f('loanPurpose2', 'Purpose of the Loan - line 2'),
      f('loanPurpose3', 'Purpose of the Loan - line 3'),
      f('otherDebt1', 'Other Loans/Debts/Obligations - Description 1'),
      f('otherDebtAmount1', 'Other Loans/Debts/Obligations - Amount 1', 'amount'),
      f('otherDebt2', 'Other Loans/Debts/Obligations - Description 2'),
      f('otherDebtAmount2', 'Other Loans/Debts/Obligations - Amount 2', 'amount'),
      f('selfGuaranteedAmount', 'Guarantors section - Self-guaranteed amount Kshs', 'amount'),
      f('selfGuaranteedAmountWords', 'Self-guaranteed amount in Words'),
      f('totalGuarantorAmountWords', 'Total amount from other guarantors - in Words'),
      f('witnessName', 'Witnessed by - Name'),
      f('witnessMemberNo', 'Witnessed by - Member number'),
      f('witnessPhone', 'Witnessed by - Phone Number', 'phone'),
      f('witnessRelationship', 'Witnessed by - Relationship'),
    ],
    lists: {
      loanProducts: {
        label: 'Loan Product Applied For (every ticked box)',
        options: LOAN_PRODUCTS,
      },
      guarantors: {
        label: 'Guarantors table (one object per filled row; ignore the "For Official Use Only - Guarantors Vetting" table)',
        max: 5,
        fields: [
          f('membershipNo', 'M No.'),
          f('name', 'Name in Full'),
          f('phone', 'Cell Phone No.', 'phone'),
          f('idNumber', 'Id No.', 'id'),
          f('groupName', 'Self-help Group Name'),
          f('amountOffered', 'Amount Offered', 'amount'),
          f('amountOfferedWords', 'Amount offered in words (line under the row)'),
        ],
      },
    },
  },

  adult: {
    title: 'Individual Membership Application Form',
    folder: 'adult_membership',
    fields: [
      f('honorific', 'Title (Mr/Mrs/Miss/Dr/Prof/Rev/Sr) - the one circled, ticked or written', 'enum', HONORIFICS),
      f('fullName', 'Name of Applicant'),
      f('nationalId', 'National ID/passport No', 'id'),
      f('gender', 'Gender (ticked box)', 'enum', ['Male', 'Female']),
      f('maritalStatus', 'Marital status (ticked box)', 'enum', MARITAL),
      f('dateOfBirth', 'Date of birth', 'date'),
      f('phone', 'Phone No (applicant information section)', 'phone'),
      f('currentAddress', 'Current Address'),
      f('areaOfResidence', 'Area of residence'),
      f('town', 'Town'),
      f('county', 'County (applicant information section)'),
      f('nationality', 'Nationality'),
      f('estateVillage', 'Estate/village'),
      f('religion', 'Religion (Catholic or Non-Catholic)', 'enum', ['Catholic', 'Non-Catholic']),
      f('employerOrBusiness', 'Current Employer/Business'),
      f('employerAddress', 'Employer/business Address'),
      f('periodInEmployment', 'Period in current employment/business'),
      f('monthlyIncomeBand', 'Current average monthly income (ticked band)', 'enum', ['0-50000', '50000-150000', '150000-250000', '250000+']),
      f('incomeCityTown', 'City/Town (source of income section)'),
      f('incomeCounty', 'County (source of income section)'),
      f('incomePhone', 'Phone (source of income section)', 'phone'),
      f('incomeEmail', 'E-mail (source of income section)', 'email'),
      f('witnessName', 'Witness name (declaration section)'),
    ],
    lists: {},
  },

  minor: {
    title: 'Minor Savings Account Application Form',
    folder: 'minor_membership',
    fields: [
      f('childFirstName', "Name of the minor - first name"),
      f('childMiddleName', 'Name of the minor - middle name(s), if any'),
      f('childLastName', 'Name of the minor - last name (surname)'),
      f('dateOfBirth', 'Date of Birth (of the minor)', 'date'),
      f('religion', 'Religion, if written'),
      f('guardianName', "Parent's/Guardian's Name"),
      f('guardianShgNo', "Parent's/Guardian's Membership No."),
      f('guardianIdNo', "Parents'/Guardians' I.D. No.", 'id'),
      f('guardianPhone', 'Phone No.', 'phone'),
      f('currentAddress', 'Current Address'),
      f('witnessName', 'Witness Name'),
    ],
    lists: {},
  },

  corporate: {
    title: 'Corporate Membership Application Form',
    folder: 'corporate_membership',
    fields: [
      f('registeredGroupName', 'Registered Group Name'),
      f('dateOfRegistration', 'Date of Registration', 'date'),
      f('totalMembers', 'Total Number of Members', 'int'),
      f('menCount', 'Men', 'int'),
      f('womenCount', 'Women', 'int'),
      f('shgMembers', 'Self-Help Group Members', 'int'),
      f('nonShgMembers', 'Non-Self-Help Group Members', 'int'),
    ],
    lists: {
      signatories: {
        label: 'Signatories (Chairperson, Secretary, Treasurer, Parish Priest rows)',
        fixedRoles: ['Chairperson', 'Secretary', 'Treasurer', 'Parish Priest'],
        fields: [f('name', 'Name written on the row'), f('contact', 'Contact', 'phone')],
      },
    },
  },
};

export function getFormType(formType) {
  const def = FORM_TYPES[formType];
  if (!def) {
    const err = new Error('Unknown form type');
    err.status = 400;
    throw err;
  }
  return def;
}

// ---------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------

function describeField(field) {
  const hints = {
    date: 'date, return as YYYY-MM-DD (the form uses day/month/year order)',
    phone: 'phone number, digits only',
    id: 'ID number, digits/letters only',
    email: 'email address',
    amount: 'amount in Kenya Shillings, digits only (no commas, no "Kshs")',
    int: 'whole number',
    enum: `exactly one of: ${(field.options || []).map((o) => JSON.stringify(o)).join(', ')}`,
    text: 'text',
  };
  return `"${field.key}": ${field.label} (${hints[field.type]})`;
}

export function buildExtractionPrompt(formType) {
  const def = getFormType(formType);
  const lines = def.fields.map(describeField);

  for (const [key, list] of Object.entries(def.lists)) {
    if (list.options) {
      lines.push(`"${key}": ${list.label} - array, each item exactly one of: ${list.options.map((o) => JSON.stringify(o)).join(', ')}`);
    } else if (list.fixedRoles) {
      lines.push(
        `"${key}": ${list.label} - array of objects {"role", ${list.fields.map((x) => `"${x.key}"`).join(', ')}}; role is one of ${list.fixedRoles
          .map((r) => JSON.stringify(r))
          .join(', ')}; ${list.fields.map((x) => `${x.key} = ${x.label} (${x.type === 'phone' ? 'phone number, digits only' : 'text'})`).join('; ')}`
      );
    } else {
      lines.push(
        `"${key}": ${list.label} - array of objects with keys ${list.fields.map((x) => `"${x.key}"`).join(', ')}; ${list.fields
          .map((x) => `${x.key} = ${describeField(x).split(': ').slice(1).join(': ')}`)
          .join('; ')}`
      );
    }
  }

  return [
    `You are transcribing a scanned, filled-in paper copy of the St Gabriel Catholic Church Self-Help Group "${def.title}" (Caritas Nairobi). Entries are usually handwritten.`,
    'Read every page image and return ONE JSON object. The possible keys are:',
    ...lines.map((l) => `- ${l}`),
    '- "uncertainFields": array of the keys above whose handwriting you could not read with confidence',
    '',
    'Rules:',
    '- Include ONLY keys that have a value written on the form. Leave out every key whose field is blank, crossed out or unreadable (and list unreadable ones in "uncertainFields").',
    '- Copy what is written. Never invent, infer or "correct" a value.',
    '- Output compact JSON on one line, with no spaces or line breaks between items.',
    '- Ignore printed labels, instructions, example text, signatures, stamps and any "For Official Use Only" sections.',
    '- For tick boxes, only report an option whose box is actually ticked, crossed or circled.',
    '- Return only the JSON object, with no commentary.',
  ].join('\n');
}

// ---------------------------------------------------------------------
// Normalisation - makes model output safe and form-ready
// ---------------------------------------------------------------------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function pad(n) {
  return String(n).padStart(2, '0');
}

function validYmd(y, m, d) {
  if (!(y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : '';
}

function expandYear(y) {
  if (y >= 100) return y;
  const currentTwoDigit = new Date().getFullYear() % 100;
  return y <= currentTwoDigit ? 2000 + y : 1900 + y;
}

/** Accepts YYYY-MM-DD, D/M/YYYY (Kenyan day-first order), D-M-YY, "12th March 1990", "March 12, 1990". */
export function normalizeDate(value) {
  const s = String(value || '').trim().toLowerCase();
  if (!s) return '';
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return validYmd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/);
  if (m) return validYmd(expandYear(+m[3]), +m[2], +m[1]);
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?[\s,-]+([a-z]+)[\s,-]+(\d{2}|\d{4})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3));
    if (mi >= 0) return validYmd(expandYear(+m[3]), mi + 1, +m[1]);
  }
  m = s.match(/^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2}|\d{4})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[1].slice(0, 3));
    if (mi >= 0) return validYmd(expandYear(+m[3]), mi + 1, +m[2]);
  }
  return '';
}

/** Kenyan numbers to the 07XXXXXXXX / 01XXXXXXXX form the online forms validate against. */
export function normalizePhone(value) {
  let digits = String(value || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (digits.startsWith('254') && digits.length === 12) digits = `0${digits.slice(3)}`;
  if (/^[17]\d{8}$/.test(digits)) digits = `0${digits}`;
  return digits;
}

export function normalizeId(value) {
  return String(value || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

export function normalizeAmount(value) {
  const s = String(value ?? '').replace(/kshs?\.?|kes|\/=|\/-|,|\s/gi, '');
  const m = s.match(/^\d+(\.\d+)?$/);
  if (!m) return '';
  const n = Number(s);
  return Number.isFinite(n) ? String(Math.round(n)) : '';
}

export function normalizeInt(value) {
  const m = String(value ?? '').replace(/,/g, '').match(/\d+/);
  return m ? String(parseInt(m[0], 10)) : '';
}

export function normalizeEmail(value) {
  const s = String(value || '').trim().toLowerCase().replace(/\s+/g, '');
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : '';
}

const ENUM_SYNONYMS = {
  male: 'Male', m: 'Male', female: 'Female', f: 'Female',
  widowed: 'Widow', widower: 'Widow', other: 'Others',
  'non catholic': 'Non-Catholic', noncatholic: 'Non-Catholic', 'roman catholic': 'Catholic',
  own: 'Owned', rent: 'Rented', rental: 'Rented',
  'sister': 'Sr', 'reverend': 'Rev', 'doctor': 'Dr', 'professor': 'Prof', 'ms': 'Miss',
};

const INCOME_BANDS = [
  { value: '0-50000', min: 0, max: 50000 },
  { value: '50000-150000', min: 50000, max: 150000 },
  { value: '150000-250000', min: 150000, max: 250000 },
];

export function normalizeEnum(value, options) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const exact = options.find((o) => o.toLowerCase() === raw.toLowerCase());
  if (exact) return exact;
  const key = raw.toLowerCase().replace(/[.\-_]/g, ' ').replace(/\s+/g, ' ').trim();
  const loose = options.find((o) => o.toLowerCase().replace(/[.\-_]/g, ' ') === key);
  if (loose) return loose;
  const syn = ENUM_SYNONYMS[key];
  if (syn && options.includes(syn)) return syn;

  // Monthly income bands: "Kshs. 50,000 - 150,000", "above 250,000"
  if (options.includes('250000+')) {
    if (/above|over|\+/i.test(raw)) return '250000+';
    const nums = (raw.replace(/,/g, '').match(/\d+/g) || []).map(Number);
    if (nums.length >= 2) {
      const band = INCOME_BANDS.find((b) => b.min === nums[0] && b.max === nums[1]);
      if (band) return band.value;
    }
  }
  return '';
}

function normalizeValue(field, value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return '';
  switch (field.type) {
    case 'date': return normalizeDate(value);
    case 'phone': return normalizePhone(value);
    case 'id': return normalizeId(value);
    case 'email': return normalizeEmail(value);
    case 'amount': return normalizeAmount(value);
    case 'int': return normalizeInt(value);
    case 'enum': return normalizeEnum(value, field.options);
    default: return String(value).replace(/\s+/g, ' ').trim();
  }
}

/**
 * Turns raw model output into { fields, lists, uncertainFields, filledCount }.
 * Unknown keys are dropped, every value is normalised to what the online
 * form expects, and anything that doesn't survive normalisation (e.g. an
 * unreadable date) comes back as "" so the member fills it in themselves.
 */
export function normalizeExtraction(formType, raw) {
  const def = getFormType(formType);
  const input = raw && typeof raw === 'object' ? raw : {};
  const fields = {};
  let filledCount = 0;

  for (const field of def.fields) {
    const v = normalizeValue(field, input[field.key]);
    fields[field.key] = v;
    if (v) filledCount++;
  }

  const lists = {};
  for (const [key, list] of Object.entries(def.lists)) {
    const arr = Array.isArray(input[key]) ? input[key] : [];
    if (list.options) {
      const picked = [...new Set(arr.map((x) => normalizeEnum(x, list.options)).filter(Boolean))];
      lists[key] = picked;
      filledCount += picked.length;
    } else if (list.fixedRoles) {
      lists[key] = list.fixedRoles.map((role) => {
        const row = arr.find((r) => r && normalizeEnum(r.role, list.fixedRoles) === role) || {};
        const out = { role };
        for (const sub of list.fields) {
          out[sub.key] = normalizeValue(sub, row[sub.key]);
          if (out[sub.key]) filledCount++;
        }
        return out;
      });
    } else {
      lists[key] = arr
        .filter((r) => r && typeof r === 'object')
        .map((r) => {
          const out = {};
          for (const sub of list.fields) out[sub.key] = normalizeValue(sub, r[sub.key]);
          return out;
        })
        .filter((r) => Object.values(r).some(Boolean))
        .slice(0, list.max || 10);
      filledCount += lists[key].reduce((n, r) => n + Object.values(r).filter(Boolean).length, 0);
    }
  }

  const allKeys = new Set([...def.fields.map((x) => x.key), ...Object.keys(def.lists)]);
  const uncertainFields = Array.isArray(input.uncertainFields)
    ? [...new Set(input.uncertainFields.map(String).map((k) => k.split(/[.[]/)[0]).filter((k) => allKeys.has(k)))]
    : [];

  return { fields, lists, uncertainFields, filledCount };
}

/**
 * Merges raw model outputs from several page batches into one object:
 * the first non-empty value wins for plain fields, arrays of options are
 * unioned, table rows are concatenated, and corporate signatory rows are
 * combined per role. Runs BEFORE normalisation, which then cleans the lot.
 */
export function mergeRawExtractions(raws) {
  const merged = {};
  const isEmpty = (v) => v === undefined || v === null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
  for (const raw of raws) {
    if (!raw || typeof raw !== 'object') continue;
    for (const [key, value] of Object.entries(raw)) {
      if (isEmpty(value)) continue;
      if (Array.isArray(value)) {
        const existing = Array.isArray(merged[key]) ? merged[key] : [];
        if (value.every((v) => typeof v !== 'object' || v === null)) {
          merged[key] = [...new Set([...existing, ...value])];
        } else if (key === 'signatories') {
          const byRole = new Map(existing.map((r) => [String(r?.role || '').toLowerCase(), r]));
          for (const row of value) {
            const role = String(row?.role || '').toLowerCase();
            const prev = byRole.get(role) || {};
            const next = { ...prev };
            for (const [k, v] of Object.entries(row || {})) if (isEmpty(next[k])) next[k] = v;
            byRole.set(role, next);
          }
          merged[key] = [...byRole.values()];
        } else {
          merged[key] = [...existing, ...value];
        }
      } else if (isEmpty(merged[key])) {
        merged[key] = value;
      }
    }
  }
  return merged;
}

/** Human labels for keys, so the UI can say "please check: Date of Birth" instead of "dateOfBirth". */
export function fieldLabels(formType) {
  const def = getFormType(formType);
  const labels = Object.fromEntries(def.fields.map((x) => [x.key, x.label.split(' (')[0]]));
  for (const [key, list] of Object.entries(def.lists)) labels[key] = list.label.split(' (')[0];
  return labels;
}

/** Parses a model reply that should be JSON but may be wrapped in ``` fences or have stray text. */
export function parseModelJson(text) {
  const s = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  try {
    return JSON.parse(s);
  } catch {
    const start = s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(s.slice(start, end + 1));
      } catch {
        /* fall through */
      }
    }
  }
  return null;
}
