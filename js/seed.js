/* -----------------------------------------------------------
 * MASTER CONFIGURATION: AGENCIES, SHEET BASELINE & DOCS
 * ----------------------------------------------------------- */
const TODAY_ISO = '2026-11-22';
const BASELINE_ISO = '2026-10-14';

function getTodayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

const AGENCIES = [
    { code: 'TSPPL',            prefix: 'TSP',  type: 'MDO',            group: 'MDO_SUB' },
    { code: 'SIPL',             prefix: 'SIP',  type: 'Sub-Contractor', group: 'MDO_SUB' },
    { code: 'SOLAR',            prefix: 'SOL',  type: 'Sub-Contractor', group: 'MDO_SUB' },
    { code: 'SM DRILL',         prefix: 'SMD',  type: 'Sub-Contractor', group: 'MDO_SUB' },
    { code: 'K5',               prefix: 'K5',   type: 'Sub-Contractor', group: 'MDO_SUB' },
    { code: 'ABS DRILL',        prefix: 'ABS',  type: 'Sub-Contractor', group: 'MDO_SUB' },
    { code: 'NML (Contractor)', prefix: 'NMLC', type: 'NML',            group: 'NML'     },
    { code: 'NML Employee',     prefix: 'NMLE', type: 'NML',            group: 'NML'     }
];

// Exact baseline counts matching the Manpower Summary Sheet (14.10.2026)
const BASELINE_COUNTS = [
    { agency: 'TSPPL',            category: 'Official',     authIssued: 38,  eligiblePending: 3, notEligible: 1, notReceived: 20  },
    { agency: 'TSPPL',            category: 'Non-Official', authIssued: 14,  eligiblePending: 4, notEligible: 3, notReceived: 11  },
    { agency: 'SIPL',             category: 'Official',     authIssued: 20,  eligiblePending: 0, notEligible: 0, notReceived: 57  },
    { agency: 'SIPL',             category: 'Non-Official', authIssued: 161, eligiblePending: 0, notEligible: 0, notReceived: 234 },
    { agency: 'SOLAR',            category: 'Official',     authIssued: 6,   eligiblePending: 0, notEligible: 0, notReceived: 0   },
    { agency: 'SOLAR',            category: 'Non-Official', authIssued: 14,  eligiblePending: 0, notEligible: 0, notReceived: 0   },
    { agency: 'SM DRILL',         category: 'Official',     authIssued: 0,   eligiblePending: 0, notEligible: 0, notReceived: 0   },
    { agency: 'SM DRILL',         category: 'Non-Official', authIssued: 0,   eligiblePending: 0, notEligible: 0, notReceived: 11  },
    { agency: 'K5',               category: 'Official',     authIssued: 0,   eligiblePending: 0, notEligible: 0, notReceived: 0   },
    { agency: 'K5',               category: 'Non-Official', authIssued: 0,   eligiblePending: 0, notEligible: 0, notReceived: 286 },
    { agency: 'ABS DRILL',        category: 'Official',     authIssued: 0,   eligiblePending: 0, notEligible: 0, notReceived: 0   },
    { agency: 'ABS DRILL',        category: 'Non-Official', authIssued: 0,   eligiblePending: 1, notEligible: 1, notReceived: 0   },
    { agency: 'NML (Contractor)', category: 'Non-Official', authIssued: 0,   eligiblePending: 0, notEligible: 0, notReceived: 23  },
    { agency: 'NML Employee',     category: 'Official',     authIssued: 0,   eligiblePending: 0, notEligible: 0, notReceived: 42  }
];

const REQUIRED_DOCS = [
    { key: 'formA',             label: 'Employee Register (Form XIII)', applicability: 'all' },
    { key: 'appointmentLetter', label: 'Appointment Letter',                 applicability: 'all' },
    { key: 'formO',             label: 'Medical (Form VIII)',                     applicability: 'all' },
    { key: 'educationDoc',      label: 'Education Qualification Doc',        applicability: 'official' },
    { key: 'vtc',               label: 'VTC Certificate',                    applicability: 'non-official' },
    { key: 'drivingLicense',    label: 'Driving License (Operator Only)',    applicability: 'non-official-operator' }
];

const FIRST_NAMES = [
    'Rajesh', 'Mukesh', 'Suresh', 'Pradeep', 'Vikram', 'Santosh', 'Ramesh', 'Dinesh',
    'Mahesh', 'Ajay', 'Vijay', 'Sanjay', 'Manoj', 'Anil', 'Sunil', 'Deepak',
    'Ashok', 'Alok', 'Rakesh', 'Kamlesh', 'Pankaj', 'Vinod', 'Pramod', 'Arvind',
    'Devendra', 'Hemant', 'Subrat', 'Bikash', 'Tapan', 'Sandeep', 'Ravi', 'Amit',
    'Sumit', 'Rohit', 'Nitin', 'Jitendra', 'Narendra', 'Mahendra', 'Gopal', 'Shankar',
    'Birendra', 'Umesh', 'Naresh', 'Ganesh', 'Harish', 'Satish', 'Kailash', 'Prakash'
];

const LAST_NAMES = [
    'Singh', 'Verma', 'Yadav', 'Mahato', 'Pandey', 'Mishra', 'Patel', 'Sahu',
    'Rathia', 'Behera', 'Majhi', 'Jena', 'Munda', 'Oraon', 'Mandal', 'Rana',
    'Prasad', 'Kumar', 'Sharma', 'Tiwari', 'Chauhan', 'Thakur', 'Netam', 'Das',
    'Nayak', 'Swain', 'Tripathi', 'Dubey', 'Shukla', 'Gupta', 'Sao', 'Banjare'
];

const OFFICIAL_ROLES = [
    'Shift In-charge', 'Mining Sirdar', 'Overman', 'Safety Supervisor',
    'Assistant Manager (Mining)', 'Surveyor', 'Electrical Supervisor', 'Blasting Officer'
];

const NON_OFFICIAL_ROLES = [
    'Tipper Operator', 'Excavator Operator', 'Drill Helper', 'Blaster Helper',
    'Fitter', 'Dozer Operator', 'Grader Operator', 'Auto Electrician', 'Welder', 'Loader Operator'
];

const OCT_DATES = [
    '2026-10-03', '2026-10-05', '2026-10-07', '2026-10-09',
    '2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14'
];

const SUBMITTED_DATES = [
    '2026-10-01', '2026-10-03', '2026-10-05', '2026-10-07',
    '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11', '2026-10-12'
];

const MEDICAL_VALID_DATES = [
    '2026-12-31', '2027-03-31', '2027-06-30', '2027-09-15', '2027-11-30'
];

const VTC_VALID_DATES = [
    '2027-05-22', '2027-08-14', '2027-10-30', '2028-01-15', '2028-03-20'
];

function isOperatorRole(role) {
    return /\b(operator|driver)\b/i.test(role || '');
}

function isDocInCategory(doc, category) {
    if (doc.applicability === 'all') return true;
    if (doc.applicability === 'official') return category === 'Official';
    return category === 'Non-Official';
}

function isDocApplicable(doc, category, role, subType = null) {
    if (doc.applicability === 'all') return true;
    if (doc.applicability === 'official') return category === 'Official';
    if (doc.applicability === 'non-official') return category === 'Non-Official';
    if (doc.applicability === 'non-official-operator') {
        if (category !== 'Non-Official') return false;
        if (subType) return subType === 'Operator';
        return isOperatorRole(role);
    }
    return false;
}

/* -----------------------------------------------------------
 * DETERMINISTIC 950-WORKER GENERATOR (885 MDO/SUB + 65 NML)
 * ----------------------------------------------------------- */
function generateInitialWorkers() {
    const generated = [];
    let globalIdx = 0;

    BASELINE_COUNTS.forEach(spec => {
        const agencyMeta = AGENCIES.find(a => a.code === spec.agency);
        const catCode = spec.category === 'Official' ? 'OFF' : 'NON';
        let seq = 1;

        const pushBatch = (count, status) => {
            for (let i = 0; i < count; i++) {
                globalIdx++;
                const first = FIRST_NAMES[(globalIdx * 7 + i * 3) % FIRST_NAMES.length];
                const last = LAST_NAMES[(globalIdx * 11 + i * 5) % LAST_NAMES.length];
                const name = `${first} ${last}`;
                const id = `${agencyMeta.prefix}-${catCode}-${String(seq).padStart(3, '0')}`;
                seq++;

                const rolePool = spec.category === 'Official' ? OFFICIAL_ROLES : NON_OFFICIAL_ROLES;
                const role = rolePool[(globalIdx + i) % rolePool.length];
                const subType = spec.category === 'Non-Official' ? (isOperatorRole(role) ? 'Operator' : 'Non-Operator') : null;
                const slug = id.replace(/[^A-Za-z0-9]/g, '_');
                const useDrive = (globalIdx % 2 === 0);
                const datePick = OCT_DATES[globalIdx % OCT_DATES.length];
                const submittedPick = SUBMITTED_DATES[globalIdx % SUBMITTED_DATES.length];
                const docs = {};
                let mergedPdfUrl = '';
                let docSubmittedDate = null;
                let lastReviewedDate = null;
                let authorizationGivenDate = null;
                let medicalNo = '';
                let medicalValidUpto = null;
                let vtcNo = '';
                let vtcValidUpto = null;
                let appointmentLetterNo = '';

                const agencyClean = spec.agency.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
                const hasDocs = (status !== 'Doc Not Received');
                if (hasDocs) {
                    const medNum = 1700 + globalIdx;
                    medicalNo = `TSC${medNum}`;
                    medicalValidUpto = MEDICAL_VALID_DATES[globalIdx % MEDICAL_VALID_DATES.length];
                    appointmentLetterNo = `${agencyClean}/APP/2026-2027/${String(seq - 1).padStart(3, '0')}`;
                    if (spec.category === 'Non-Official') {
                        const batchDay = String((globalIdx % 28) + 1).padStart(2, '0');
                        const batchSeq = 40 + (globalIdx % 50);
                        vtcNo = `PBNW/VTC/O-TSC ${medNum + 2}/A-MDO:${batchDay}/${batchSeq}/2026`;
                        vtcValidUpto = VTC_VALID_DATES[globalIdx % VTC_VALID_DATES.length];
                    }
                }

                if (status === 'Authorization Issued') {
                    mergedPdfUrl = useDrive
                        ? `https://drive.google.com/file/d/1NTPC_${slug}/view?usp=sharing`
                        : `https://1drv.ms/b/s!NTPC_MATS_${slug}`;
                    docSubmittedDate = submittedPick;
                    lastReviewedDate = datePick;
                    authorizationGivenDate = datePick;
                    REQUIRED_DOCS.forEach(d => {
                        docs[d.key] = isDocApplicable(d, spec.category, role, subType) ? 'Verified' : 'N/A';
                    });
                } else if (status === 'Pending') {
                    mergedPdfUrl = useDrive
                        ? `https://drive.google.com/file/d/1NTPC_${slug}/view?usp=sharing`
                        : `https://1drv.ms/b/s!NTPC_MATS_${slug}`;
                    docSubmittedDate = submittedPick;
                    lastReviewedDate = '2026-10-14';
                    authorizationGivenDate = null;
                    REQUIRED_DOCS.forEach(d => {
                        docs[d.key] = isDocApplicable(d, spec.category, role, subType) ? 'Verified' : 'N/A';
                    });
                } else if (status === 'Not Eligible') {
                    mergedPdfUrl = useDrive
                        ? `https://drive.google.com/file/d/1NTPC_${slug}/view?usp=sharing`
                        : `https://1drv.ms/b/s!NTPC_MATS_${slug}`;
                    docSubmittedDate = submittedPick;
                    lastReviewedDate = '2026-10-14';
                    authorizationGivenDate = null;
                    let appIdx = 0;
                    REQUIRED_DOCS.forEach(d => {
                        if (!isDocApplicable(d, spec.category, role, subType)) {
                            docs[d.key] = 'N/A';
                        } else {
                            if (appIdx < 2) docs[d.key] = 'Verified';
                            else if (appIdx === 2) docs[d.key] = 'Flagged';
                            else docs[d.key] = (appIdx === 3 && i % 2 === 0) ? 'Flagged' : 'Pending';
                            appIdx++;
                        }
                    });
                } else {
                    mergedPdfUrl = '';
                    docSubmittedDate = null;
                    lastReviewedDate = null;
                    authorizationGivenDate = null;
                    REQUIRED_DOCS.forEach(d => {
                        docs[d.key] = isDocApplicable(d, spec.category, role, subType) ? 'Pending' : 'N/A';
                    });
                }

                generated.push({
                    id,
                    name,
                    agency: spec.agency,
                    category: spec.category,
                    subType,
                    role,
                    status,
                    mergedPdfUrl,
                    medicalNo,
                    medicalValidUpto,
                    vtcNo,
                    vtcValidUpto,
                    appointmentLetterNo,
                    docSubmittedDate,
                    lastReviewedDate,
                    authorizationGivenDate,
                    docs
                });
            }
        };

        pushBatch(spec.authIssued, 'Authorization Issued');
        pushBatch(spec.eligiblePending, 'Pending');
        pushBatch(spec.notEligible, 'Not Eligible');
        pushBatch(spec.notReceived, 'Doc Not Received');
    });

    return generated;
}
